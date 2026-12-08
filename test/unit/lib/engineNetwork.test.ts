import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POKEAPI } from '../../../src/lib/constants'
import type { MoveDetail } from '../../../src/lib/types'
import { dexNode, levelMove } from '../../__mocks__/fixtures'

type Engine = typeof import('../../../src/lib/engine')

interface Variety { is_default?: boolean; pokemon: { name: string; url: string } }

interface FakeApi {
  fetch: ReturnType<typeof vi.fn>
  species: Record<string, { varieties: Variety[]; [key: string]: unknown }>
  pokemon: Record<string, Record<string, unknown>>
  failing: Set<string>
}

function installFakeApi(speciesList: Record<string, string>): FakeApi {
  const api: FakeApi = { fetch: vi.fn(), species: {}, pokemon: {}, failing: new Set() }
  api.fetch.mockImplementation(async (url: string) => {
    const respond = (status: number, body: unknown) => ({ ok: status === 200, status, json: async () => body })
    if (api.failing.has(url)) return respond(500, null)
    if (url === `${POKEAPI}/pokemon-species?limit=2000`) {
      return respond(200, { results: Object.values(speciesList).map(name => ({ name })) })
    }
    const speciesMatch = url.match(/\/pokemon-species\/(.+)$/)
    if (speciesMatch && api.species[speciesMatch[1]]) return respond(200, api.species[speciesMatch[1]])
    if (api.pokemon[url]) return respond(200, api.pokemon[url])
    const typeMatch = url.match(/\/type\/(.+)$/)
    if (typeMatch) return respond(200, TYPE_RELATIONS[typeMatch[1]])
    return respond(404, null)
  })
  vi.stubGlobal('fetch', api.fetch)
  return api
}

const TYPE_RELATIONS: Record<string, unknown> = {
  fire: {
    damage_relations: {
      double_damage_from: [{ name: 'water' }, { name: 'ground' }],
      half_damage_from: [{ name: 'fire' }, { name: 'grass' }],
      no_damage_from: [],
      double_damage_to: [{ name: 'grass' }]
    }
  },
  flying: {
    damage_relations: {
      double_damage_from: [{ name: 'electric' }],
      half_damage_from: [{ name: 'grass' }],
      no_damage_from: [{ name: 'ground' }],
      double_damage_to: [{ name: 'bug' }]
    }
  }
}

const speciesFixture = (name: string, varieties: Variety[], extra: Record<string, unknown> = {}) => ({
  id: 25,
  name,
  varieties,
  genera: [{ language: { name: 'es' }, genus: 'Ratón' }],
  flavor_text_entries: [{ language: { name: 'es' }, flavor_text: 'Texto\nde  prueba\f.' }],
  gender_rate: 4,
  capture_rate: 100,
  base_happiness: 50,
  egg_groups: [{ name: 'field', url: '' }],
  ...extra
})

const pokemonFixture = (art: string | null = 'https://img/art.png') => ({
  weight: 60,
  height: 4,
  base_experience: 112,
  sprites: { front_default: 'https://img/front.png', other: { 'official-artwork': { front_default: art } } }
})

let engine: Engine

beforeEach(async () => {
  vi.resetModules()
  engine = await import('../../../src/lib/engine')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchJson', () => {
  it('should cache successful responses per URL', async () => {
    const api = installFakeApi({})
    api.pokemon['https://x/a'] = { ok: 1 }
    expect(await engine.fetchJson('https://x/a')).toEqual({ ok: 1 })
    expect(await engine.fetchJson('https://x/a')).toEqual({ ok: 1 })
    expect(api.fetch).toHaveBeenCalledTimes(1)
  })

  it('should reject with the status and URL when PokéAPI answers an error', async () => {
    installFakeApi({})
    await expect(engine.fetchJson('https://x/missing')).rejects.toThrow('pokeapi 404 -> https://x/missing')
  })
})

describe('mapPool', () => {
  it('should map every item preserving order and turn failures into null', async () => {
    const result = await engine.mapPool([1, 2, 3, 4], 2, async n => {
      if (n === 3) throw new Error('boom')
      return n * 10
    })
    expect(result).toEqual([10, 20, null, 40])
  })

  it('should never run more workers than the limit', async () => {
    let running = 0
    let peak = 0
    await engine.mapPool([1, 2, 3, 4, 5, 6], 2, async n => {
      running++
      peak = Math.max(peak, running)
      await Promise.resolve()
      running--
      return n
    })
    expect(peak).toBeLessThanOrEqual(2)
  })

  it('should return an empty list for no items', async () => {
    expect(await engine.mapPool([], 3, async n => n)).toEqual([])
  })
})

describe('generation and region', () => {
  it.each([
    [1, 'I', 'Kanto'], [151, 'I', 'Kanto'], [152, 'II', 'Johto'], [386, 'III', 'Hoenn'],
    [493, 'IV', 'Sinnoh'], [649, 'V', 'Teselia'], [721, 'VI', 'Kalos'], [809, 'VII', 'Alola'],
    [905, 'VIII', 'Galar'], [1025, 'IX', 'Paldea']
  ])('should map dex number %i to generation %s and region %s', (num, gen, region) => {
    expect(engine.pokemonGeneration(num)).toBe(gen)
    expect(engine.pokemonRegion(num)).toBe(region)
  })

  it('should treat null and out-of-range numbers as Añil exclusives', () => {
    expect(engine.pokemonGeneration(null)).toBeNull()
    expect(engine.pokemonGeneration(2000)).toBeNull()
    expect(engine.pokemonRegion(null)).toBe('Añil')
    expect(engine.pokemonRegion(2000)).toBe('Añil')
  })
})

describe('Spanish text helpers', () => {
  it('should prefer the Spanish name and fall back otherwise', () => {
    expect(engine.esName([{ language: { name: 'en' }, name: 'Mouse' }, { language: { name: 'es' }, name: 'Ratón' }], 'x')).toBe('Ratón')
    expect(engine.esName([{ language: { name: 'en' }, name: 'Mouse' }], 'fallback')).toBe('fallback')
    expect(engine.esName(undefined, 'fallback')).toBe('fallback')
  })

  it('should read the Spanish genus or an empty string', () => {
    expect(engine.esGenus({ genera: [{ language: { name: 'es' }, genus: 'Ratón' }] })).toBe('Ratón')
    expect(engine.esGenus({ genera: [{ language: { name: 'en' }, genus: 'Mouse' }] })).toBe('')
    expect(engine.esGenus({})).toBe('')
  })

  it('should clean the last Spanish flavor text entry', () => {
    const species = {
      flavor_text_entries: [
        { language: { name: 'es' }, flavor_text: 'viejo' },
        { language: { name: 'en' }, flavor_text: 'english' },
        { language: { name: 'es' }, flavor_text: 'Línea uno\nlínea\f dos\r  fin ' }
      ]
    }
    expect(engine.esFlavorText(species)).toBe('Línea uno línea dos fin')
    expect(engine.esFlavorText({ flavor_text_entries: [{ language: { name: 'en' }, flavor_text: 'x' }] })).toBe('')
    expect(engine.esFlavorText({})).toBe('')
  })

  it('should pick the official artwork, then the front sprite, then nothing', () => {
    expect(engine.artworkUrl(pokemonFixture('https://art'))).toBe('https://art')
    expect(engine.artworkUrl(pokemonFixture(null))).toBe('https://img/front.png')
    expect(engine.artworkUrl({ sprites: {} })).toBe('')
    expect(engine.artworkUrl(undefined)).toBe('')
  })
})

describe('stats and moves conversion', () => {
  it('should convert a PokéAPI stat list to a map', () => {
    expect(engine.statsToMap([{ stat: { name: 'hp' }, base_stat: 35 }, { stat: { name: 'speed' }, base_stat: 90 }]))
      .toEqual({ hp: 35, speed: 90 })
  })

  it('should translate the level moves of a real Añil species', async () => {
    const { getAnilSpecies } = await import('../../../src/lib/anilData')
    const moves = engine.anilLevelMoves(getAnilSpecies('PIKACHU')!)
    expect(moves.length).toBeGreaterThan(0)
    for (const m of moves) {
      expect(['physical', 'special', 'status']).toContain(m.damage_class)
      expect(m.label).toBeTruthy()
    }
  })

  it('should read the level moves stored in a node', () => {
    expect(engine.levelMovesOf(dexNode({ customLevelMoves: [levelMove({ name: 'X' })] }))).toHaveLength(1)
    expect(engine.levelMovesOf(dexNode())).toEqual([])
  })
})

describe('computeTypeMatchups', () => {
  it('should combine weaknesses, resistances and immunities of a dual type', async () => {
    installFakeApi({})
    const result = await engine.computeTypeMatchups(['fire', 'flying'])
    expect(Object.fromEntries(result.weak)).toMatchObject({ water: 2, electric: 2 })
    expect(Object.fromEntries(result.resist)).toMatchObject({ fire: 0.5, grass: 0.25 })
    expect(result.immune.map(([t]) => t)).toEqual(['ground'])
    expect(result.superEff.map(([t]) => t).sort()).toEqual(['bug', 'grass'])
  })
})

describe('slug maps', () => {
  it('should build the reverse slug map once and reuse the cache', async () => {
    const api = installFakeApi({ MRMIME: 'mr-mime', PIKACHU: 'pikachu' })
    const url = `${POKEAPI}/pokemon-species?limit=2000`
    const map = await engine.buildReverseSlugMap('species', url)
    expect(map.get('MRMIME')).toBe('mr-mime')
    expect(await engine.buildReverseSlugMap('species', url)).toBe(map)
    expect(api.fetch).toHaveBeenCalledTimes(1)
  })

  it('should share one request between concurrent callers', async () => {
    const api = installFakeApi({ PIKACHU: 'pikachu' })
    const url = `${POKEAPI}/pokemon-species?limit=2000`
    const [a, b] = await Promise.all([engine.buildReverseSlugMap('c', url), engine.buildReverseSlugMap('c', url)])
    expect(a).toBe(b)
    expect(api.fetch).toHaveBeenCalledTimes(1)
  })

  it('should return an empty map without caching it when PokéAPI is unavailable', async () => {
    const api = installFakeApi({ PIKACHU: 'pikachu' })
    const url = `${POKEAPI}/pokemon-species?limit=2000`
    api.failing.add(url)
    expect((await engine.buildReverseSlugMap('down', url)).size).toBe(0)
    api.failing.delete(url)
    expect((await engine.buildReverseSlugMap('down', url)).get('PIKACHU')).toBe('pikachu')
  })

  it('should resolve raw ids through the map ignoring separators and case', () => {
    const map = new Map([['MRMIME', 'mr-mime']])
    expect(engine.resolveViaMap(map, 'mr_mime')).toBe('mr-mime')
    expect(engine.resolveViaMap(map, 'Mr-Mime')).toBe('mr-mime')
    expect(engine.resolveViaMap(map, 'unknown')).toBeNull()
    expect(engine.resolveViaMap(map, null)).toBeNull()
    expect(engine.resolveViaMap(map, '')).toBeNull()
  })
})

describe('tryFetchPokeApi', () => {
  it('should return the species and its default variety', async () => {
    const api = installFakeApi({})
    api.species.pikachu = speciesFixture('pikachu', [
      { pokemon: { name: 'pikachu-cap', url: 'https://p/cap' } },
      { is_default: true, pokemon: { name: 'pikachu', url: 'https://p/1' } }
    ])
    api.pokemon['https://p/1'] = pokemonFixture()
    const result = await engine.tryFetchPokeApi('PIKACHU', new Map([['PIKACHU', 'pikachu']]))
    expect(result?.species.name).toBe('pikachu')
    expect(result?.pokeData.weight).toBe(60)
  })

  it('should use the first variety when none is flagged as default', async () => {
    const api = installFakeApi({})
    api.species.pikachu = speciesFixture('pikachu', [{ pokemon: { name: 'pikachu', url: 'https://p/2' } }])
    api.pokemon['https://p/2'] = pokemonFixture()
    expect(await engine.tryFetchPokeApi('PIKACHU', new Map([['PIKACHU', 'pikachu']]))).not.toBeNull()
  })

  it('should return null when the species has no slug or the request fails', async () => {
    installFakeApi({})
    expect(await engine.tryFetchPokeApi('PIKACHU', new Map())).toBeNull()
    expect(await engine.tryFetchPokeApi('PIKACHU', new Map([['PIKACHU', 'pikachu']]))).toBeNull()
  })
})

describe('buildAnilNodes', () => {
  it('should build local nodes for a species PokéAPI does not know', async () => {
    installFakeApi({})
    const nodes = await engine.buildAnilNodes('PICHU', true, new Map())
    const pichu = nodes[0]
    expect(pichu).toMatchObject({ internalName: 'PICHU', stageKind: 'base', evoLabel: 'Forma base', isCustom: true, dexNum: null })
    expect(pichu.sprite).toBe('/anil-sprites/pichu.png')
    expect(nodes.map(n => n.internalName)).toEqual(expect.arrayContaining(['PIKACHU', 'RAICHU']))
    const pikachu = nodes.find(n => n.internalName === 'PIKACHU' && n.stageKind === 'evo')!
    expect(pikachu.parentInternalName).toBe('PICHU')
    expect(pikachu.evoLabel).not.toBe('')
  })

  it('should add mega nodes with their stone or move requirement', async () => {
    installFakeApi({})
    const venusaur = await engine.buildAnilNodes('VENUSAUR', true, new Map())
    const megas = venusaur.filter(n => n.stageKind === 'mega')
    expect(megas.map(m => m.displayName)).toEqual(['Mega Venusaur X', 'Mega Venusaur Y'])
    expect(megas[0].megaStone).toBe('Venusaurita X')
    expect(megas[0].evoLabel).toBe('Requiere Venusaurita X equipada en combate')
    expect(megas[0].isMega).toBe(true)
    expect(megas[0].parentInternalName).toBe('VENUSAUR')

    const rayquaza = await engine.buildAnilNodes('RAYQUAZA', true, new Map())
    const mega = rayquaza.find(n => n.stageKind === 'mega')!
    expect(mega.megaStone).toBeNull()
    expect(mega.evoLabel).toMatch(/^Se activa conociendo .* \(sin piedra\)$/)
  })

  it('should use PokéAPI data when the species exists there', async () => {
    const api = installFakeApi({ PIKACHU: 'pikachu' })
    api.species.pikachu = speciesFixture('pikachu', [{ is_default: true, pokemon: { name: 'pikachu', url: 'https://p/1' } }])
    api.pokemon['https://p/1'] = pokemonFixture()
    const nodes = await engine.buildAnilNodes('PIKACHU', false, new Map([['PIKACHU', 'pikachu']]))
    const base = nodes[0]
    expect(base).toMatchObject({ internalName: 'PIKACHU', stageKind: 'evo', evoLabel: '', isCustom: false, dexNum: 25 })
    expect(base.sprite).toBe('https://img/art.png')
    const mega = nodes.find(n => n.stageKind === 'mega')!
    expect(mega.sprite).toBe('/anil-sprites/megas/pikachu.png')
  })

  it('should fetch the species map itself when none is given and skip visited or unknown species', async () => {
    installFakeApi({})
    const visited = new Set<string>(['PICHU'])
    expect(await engine.buildAnilNodes('PICHU', true, undefined, visited)).toEqual([])
    expect(await engine.buildAnilNodes('NOTASPECIES', true)).toEqual([])
    expect((await engine.buildAnilNodes('PICHU', true)).length).toBeGreaterThan(1)
  })

  it('should fall back to the placeholder when a mega has no artwork anywhere', async () => {
    const api = installFakeApi({ CHARIZARD: 'charizard' })
    api.species.charizard = speciesFixture('charizard', [{ is_default: true, pokemon: { name: 'charizard', url: 'https://p/6' } }])
    api.pokemon['https://p/6'] = pokemonFixture()
    const nodes = await engine.buildAnilNodes('CHARIZARD', true, new Map([['CHARIZARD', 'charizard']]))
    const mega = nodes.find(n => n.stageKind === 'mega')!
    expect(mega.sprite.startsWith('data:image/svg+xml')).toBe(true)
  })

  it('should use the mega variety artwork from PokéAPI when it has one', async () => {
    const api = installFakeApi({ CHARIZARD: 'charizard' })
    api.species.charizard = speciesFixture('charizard', [
      { is_default: true, pokemon: { name: 'charizard', url: 'https://p/6' } },
      { pokemon: { name: 'charizard-mega-x', url: 'https://p/6x' } },
      { pokemon: { name: 'charizard-mega-y', url: 'https://p/6y' } }
    ])
    api.pokemon['https://p/6'] = pokemonFixture()
    api.pokemon['https://p/6x'] = pokemonFixture('https://art/mega-x')
    api.pokemon['https://p/6y'] = pokemonFixture('https://art/mega-y')
    const nodes = await engine.buildAnilNodes('CHARIZARD', true, new Map([['CHARIZARD', 'charizard']]))
    const sprites = nodes.filter(n => n.stageKind === 'mega').map(n => n.sprite)
    expect(sprites).toEqual(['https://art/mega-x', 'https://art/mega-y'])
  })
})

describe('megaSpriteUrl', () => {
  const tatsugiri = (varieties: Variety[]) => {
    const api = installFakeApi({ TATSUGIRI: 'tatsugiri' })
    api.species.tatsugiri = speciesFixture('tatsugiri', varieties)
    for (const v of varieties) api.pokemon[v.pokemon.url] = pokemonFixture(`art:${v.pokemon.name}`)
    return api
  }
  const v = (name: string): Variety => ({ pokemon: { name, url: `https://p/${name}` } })

  it('should prefer the local override of the game', async () => {
    installFakeApi({})
    expect(await engine.megaSpriteUrl('PIKACHU', 'Mega Pikachu')).toBe('/anil-sprites/megas/pikachu.png')
    expect(await engine.megaSpriteUrl('VENUSAUR', 'Mega Venusaur X')).toBe('/anil-sprites/megas/venusaur-x.png')
    expect(await engine.megaSpriteUrl('GENGAR', 'Mega Gengar Y')).toBe('/anil-sprites/megas/gengar-y.png')
    expect(await engine.megaSpriteUrl('TATSUGIRI', 'Tatsugiri Curvada')).toBe('/anil-sprites/megas/tatsugiri-curly.png')
  })

  it('should pick the only mega variety of a species', async () => {
    tatsugiri([v('tatsugiri-mega')])
    expect(await engine.megaSpriteUrl('TATSUGIRI', 'Forma recta')).toBe('art:tatsugiri-mega')
  })

  it('should pick the variety named by the keyword of the form', async () => {
    tatsugiri([v('tatsugiri-mega-curly'), v('tatsugiri-mega-stretchy')])
    expect(await engine.megaSpriteUrl('TATSUGIRI', 'Tatsugiri Recta')).toBe('art:tatsugiri-mega-stretchy')
  })

  it('should pick the variety that ends with the X or Y suffix of the form', async () => {
    tatsugiri([v('tatsugiri-mega-x'), v('tatsugiri-mega-y')])
    expect(await engine.megaSpriteUrl('TATSUGIRI', 'Mega Tatsugiri Y')).toBe('art:tatsugiri-mega-y')
  })

  it('should fall back to the first mega that is not X or Y when nothing matches', async () => {
    tatsugiri([v('tatsugiri-mega-x'), v('tatsugiri-mega-y'), v('tatsugiri-mega-z')])
    expect(await engine.megaSpriteUrl('TATSUGIRI', null)).toBe('art:tatsugiri-mega-z')
  })

  it('should fall back to the first variety when every mega is an X or Y', async () => {
    tatsugiri([v('tatsugiri-mega-x'), v('tatsugiri-mega-y')])
    expect(await engine.megaSpriteUrl('TATSUGIRI', 'zzz')).toBe('art:tatsugiri-mega-x')
  })

  it('should return null when the species has no mega variety', async () => {
    tatsugiri([v('tatsugiri')])
    expect(await engine.megaSpriteUrl('TATSUGIRI', 'Forma recta')).toBeNull()
  })

  it('should return null when the species has no slug', async () => {
    installFakeApi({})
    expect(await engine.megaSpriteUrl('TATSUGIRI', 'Forma recta')).toBeNull()
  })

  it('should return null when the request answers with an HTTP error', async () => {
    const api = tatsugiri([v('tatsugiri-mega-a'), v('tatsugiri-mega-b')])
    api.failing.add('https://p/tatsugiri-mega-a')
    expect(await engine.megaSpriteUrl('TATSUGIRI', 'Forma recta')).toBeNull()
  })

  it('should return null when the request fails because the network is offline', async () => {
    tatsugiri([v('tatsugiri-mega-a'), v('tatsugiri-mega-b')])
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect(await engine.megaSpriteUrl('TATSUGIRI', 'Forma recta')).toBeNull()
  })
})

describe('species index and local sprites', () => {
  it('should map internal names to their position in the Añil Pokédex', async () => {
    const keys = engine.familyOrderedSpeciesKeys()
    expect(engine.speciesNationalNumber(keys[0])).toBe(1)
    expect(engine.speciesNationalNumber(keys[9])).toBe(10)
    expect(engine.speciesNationalNumber('NOPE')).toBe(0)
    const index = await engine.loadSpeciesIndex()
    expect(index).toHaveLength(keys.length)
    expect(await engine.loadSpeciesIndex()).toBe(index)
    expect(index[0]).toMatchObject({ internalName: keys[0], num: 1 })
  })

  it('should expose local sprites only for the Añil exclusives', () => {
    expect(engine.localSpriteUrl('ROYALEON')).toBe('/anil-sprites/royaleon.png')
    expect(engine.localSpriteUrl('PIKACHU')).toBe('')
    expect(engine.localSpriteUrl(null)).toBe('')
    expect(engine.localSpriteUrl(undefined)).toBe('')
  })
})

describe('move descriptions', () => {
  const move = (over: Partial<MoveDetail>): MoveDetail => ({ name: 'X', label: 'X', type: 'fire', damage_class: 'physical', power: 50, accuracy: 100, ...over })

  it.each([
    [{ isHazard: true }, 'Trampa', 'Trampa de entrada'],
    [{ isBoost: true }, 'Impulso', 'Potencia sus stats'],
    [{ isRecovery: true }, 'Recuperación', 'Recuperación'],
    [{ isUtility: true }, 'Utilidad', 'Utilidad / control'],
    [{ stab: true }, 'STAB', 'STAB'],
    [{}, 'Cobertura', 'Cobertura']
  ] as [Partial<MoveDetail>, string, string][])('should tag %j as %s', (flags, tag, description) => {
    expect(engine.moveShortTag(move(flags))).toBe(tag)
    expect(engine.describeMovePick(move({ ...flags, type: flags.stab ? 'fire' : 'water' }), ['fire'])).toContain(description)
  })
})

describe('computeSet', () => {
  const stats = { hp: 80, attack: 100, defense: 80, 'special-attack': 60, 'special-defense': 80, speed: 100 }

  it('should force the non-hidden ability and the stone item for a mega form', () => {
    const abilities = [
      { id: 'HIDDEN', name: 'Oculta', hidden: true },
      { id: 'NORMAL', name: 'Normal', hidden: false }
    ]
    const set = engine.computeSet({ stats, isMega: true, megaStone: 'Charizardita X' }, abilities)
    expect(set.ability).toEqual({ id: 'NORMAL', name: 'Normal' })
    expect(set.item).toContain('Charizardita X')
    expect(set.item).toContain('obligatoria')
  })

  it('should mention that a stone-less mega is activated with its move', () => {
    const set = engine.computeSet({ stats, isMega: true, megaStone: null }, [{ id: 'A', name: 'A', hidden: true }])
    expect(set.item).toBe('Ninguno (se activa con el movimiento correspondiente)')
    expect(set.ability).toEqual({ id: 'A', name: 'A' })
  })

  it('should return an empty ability when the species has none', () => {
    expect(engine.computeSet({ stats, isMega: true }, []).ability).toEqual({ id: '', name: '' })
    expect(engine.computeSet({ stats, isMega: false }).ability).toEqual({ id: '', name: '' })
  })

  it('should choose an ability for regular forms using the detail lookup', () => {
    const abilities = [{ id: 'A', name: 'A', hidden: false }, { id: 'B', name: 'B', hidden: false }]
    const detail = (id: string) => (id === 'B' ? { description: 'Duplica el ataque del Pokémon', flags: [] } : null)
    expect(engine.computeSet({ stats, isMega: false }, abilities, detail).ability.id).toBe('B')
  })
})

describe('role based picks', () => {
  it.each([
    ['sweeper-physical', 'attack'], ['sweeper-special', 'special-attack'], ['breaker-physical', 'attack'],
    ['breaker-special', 'special-attack'], ['mixed', 'attack'], ['mixed', 'special-attack'],
    ['wall-physical', 'attack'], ['wall-special', 'special-attack']
  ] as const)('should give a six value EV spread for %s (%s)', (role, offense) => {
    const spread = engine.pickEVsArray(role, offense)
    expect(spread).toHaveLength(6)
    expect(spread.reduce((a, b) => a + b, 0)).toBe(508)
    expect(engine.pickEVs(role, offense)).toContain('252')
  })

  it('should zero the Attack IV only for special attackers', () => {
    expect(engine.pickIVsArray('sweeper-special')).toEqual([31, 0, 31, 31, 31, 31])
    expect(engine.pickIVsArray('breaker-special')).toEqual([31, 0, 31, 31, 31, 31])
    expect(engine.pickIVsArray('wall-physical')).toEqual([31, 31, 31, 31, 31, 31])
    expect(engine.pickIVs('breaker-special')).toContain('0 en Ataque')
    expect(engine.pickIVs('mixed')).toBe('31 en todo')
  })

  it('should suggest items per role', () => {
    expect(engine.pickItemKeys('sweeper-physical', true, 90)).toEqual(['LIFEORB'])
    expect(engine.pickItemKeys('sweeper-special', false, 80)).toEqual(['CHOICESCARF'])
    expect(engine.pickItemKeys('sweeper-physical', false, 120)).toEqual(['CHOICEBAND', 'CHOICESPECS'])
    expect(engine.pickItemKeys('breaker-physical', false, 60)).toEqual(['CHOICEBAND'])
    expect(engine.pickItemKeys('breaker-special', false, 60)).toEqual(['CHOICESPECS'])
    expect(engine.pickItemKeys('mixed', false, 60)).toEqual(['LIFEORB'])
    expect(engine.pickItemKeys('wall-special', false, 60)).toEqual(['LEFTOVERS'])
  })
})
