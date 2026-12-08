import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnilSpecies } from '../../../src/lib/anilData'

const species = (over: Partial<AnilSpecies>): AnilSpecies => ({
  name: 'Fixture',
  types: ['normal'],
  baseStats: [50, 50, 50, 50, 50, 50],
  category: 'Cat',
  flavor: 'Flavor',
  heightM: 1.5,
  weightKg: 20,
  abilities: [{ id: 'KEENEYE', name: 'Vista Lince', hidden: false }],
  catchRate: 45,
  happiness: 70,
  growthRate: 'Medium',
  eggGroups: ['Field'],
  genderRatio: 'Female50Percent',
  baseExp: 64,
  evolutions: [],
  formEvolutions: [],
  megas: [],
  tutorMoves: [],
  eggMoves: [],
  levelMoves: [{ level: 1, move: 'TACKLE' }, { level: 5, move: 'NOTAMOVE' }],
  ...over
})

const FIXTURES: Record<string, AnilSpecies> = {
  ALPHA: species({
    name: 'Alpha',
    category: '',
    flavor: '',
    weightKg: 0,
    heightM: 0,
    catchRate: null,
    happiness: null,
    baseExp: null,
    eggGroups: [],
    genderRatio: 'Strange',
    evolutions: [
      { target: 'BETA', method: 'Level', param: '10' },
      { target: 'GONE', method: 'Level', param: '12' },
      { target: 'BETA', method: 'None', param: null }
    ],
    formEvolutions: [
      { form: 1, formName: 'Alola', evolutions: [{ target: 'GAMMA', method: 'Trade', param: null }, { target: 'GONE', method: 'None', param: null }] },
      { form: 2, formName: null, evolutions: [{ target: 'DELTA', method: 'Trade', param: null }] }
    ],
    megas: [
      { formName: null, megaStone: 'ALPHAITE', megaStoneName: 'Alphaita', megaMove: 'NOTAMOVE', baseStats: [1, 2, 3, 4, 5, 6], types: ['fire'], abilities: ['THICKFAT'] },
      { formName: 'Mega Alpha Prime', megaStone: null, megaStoneName: null, megaMove: 'TACKLE', baseStats: null, types: null, abilities: null },
      { formName: 'Mega Alpha Empty', megaStone: 'X', megaStoneName: 'Equis', megaMove: null, baseStats: [], types: [], abilities: [] }
    ]
  }),
  BETA: species({
    name: 'Beta',
    genderRatio: null,
    catchRate: null,
    megas: [{ formName: null, megaStone: 'BETAITE', megaStoneName: 'Betaita', megaMove: null, baseStats: null, types: null, abilities: null }]
  }),
  GAMMA: species({ name: 'Mega Gamma', genderRatio: 'AlwaysFemale' }),
  DELTA: species({ name: 'Delta', genderRatio: 'Unknown', evolutions: [{ target: 'ALPHA', method: 'Level', param: '1' }] })
}

vi.mock('../../../src/lib/anilData', async importOriginal => {
  const original = await importOriginal<typeof import('../../../src/lib/anilData')>()
  return { ...original, getAnilSpecies: (name: string) => FIXTURES[name] ?? original.getAnilSpecies(name) }
})

type Engine = typeof import('../../../src/lib/engine')
let engine: Engine

function installApi(known: string[]) {
  const respond = (status: number, body: unknown) => ({ ok: status === 200, status, json: async () => body })
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('pokemon-species?limit=2000')) return respond(200, { results: known.map(k => ({ name: k.toLowerCase() })) })
    const match = url.match(/pokemon-species\/(.+)$/)
    if (match && known.includes(match[1].toUpperCase())) {
      return respond(200, {
        id: 77,
        name: match[1],
        varieties: [{ is_default: true, pokemon: { name: match[1], url: `https://p/${match[1]}` } }],
        genera: [{ language: { name: 'es' }, genus: 'Genus API' }],
        flavor_text_entries: [{ language: { name: 'es' }, flavor_text: 'Texto API' }],
        gender_rate: 3,
        capture_rate: 33,
        base_happiness: 22,
        egg_groups: [{ name: 'api-egg', url: '' }]
      })
    }
    if (url.startsWith('https://p/')) return respond(200, { weight: 90, height: 12, base_experience: 120, sprites: { front_default: 'https://front' } })
    return respond(404, null)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(async () => {
  vi.resetModules()
  engine = await import('../../../src/lib/engine')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('buildAnilNodes with PokéAPI data and sparse Añil data', () => {
  it('should fill missing Añil fields from PokéAPI', async () => {
    installApi(['ALPHA'])
    const nodes = await engine.buildAnilNodes('ALPHA', true, new Map([['ALPHA', 'alpha']]))
    const alpha = nodes[0]
    expect(alpha).toMatchObject({
      dexNum: 77, genus: 'Genus API', flavorText: 'Texto API', weightKg: '9.0', heightM: '1.2',
      genderRate: 3, captureRate: 33, baseHappiness: 22, baseExperience: 120, isCustom: false, speciesSlug: 'alpha'
    })
    expect(alpha.eggGroups).toEqual([{ name: 'api-egg', url: '' }])
    expect(alpha.customLevelMoves.map(m => m.name)).toEqual(['TACKLE'])
  })

  it('should describe megas by stone, by move and with default names and overrides', async () => {
    installApi(['ALPHA'])
    const nodes = await engine.buildAnilNodes('ALPHA', true, new Map([['ALPHA', 'alpha']]))
    const megas = nodes.filter(n => n.stageKind === 'mega')
    expect(megas.map(m => m.displayName)).toEqual(['Mega Alpha', 'Mega Alpha Prime', 'Mega Alpha Empty', 'Mega Beta'])
    expect(megas[0].evoLabel).toBe('Se activa conociendo NOTAMOVE (sin piedra)')
    expect(megas[0].stats).toMatchObject({ hp: 1, speed: 6 })
    expect(megas[0].types).toEqual(['fire'])
    expect(megas[0].abilities[0].ability.name).toBe('Sebo')
    expect(megas[1].evoLabel).toMatch(/^Se activa conociendo .* \(sin piedra\)$/)
    expect(megas[1].stats).toMatchObject({ hp: 50 })
    expect(megas[2].types).toEqual(['normal'])
    expect(megas[2].abilities[0].ability.name).toBe('Vista Lince')
    expect(megas[2].megaStone).toBe('Equis')
  })

  it('should follow base and form evolutions once, skipping None and unknown species', async () => {
    installApi(['ALPHA'])
    const nodes = await engine.buildAnilNodes('ALPHA', true, new Map([['ALPHA', 'alpha']]))
    const evos = nodes.filter(n => n.stageKind === 'evo')
    expect(evos.map(n => n.internalName)).toEqual(['BETA', 'GAMMA', 'DELTA'])
    expect(evos[0].evoLabel).toContain('nivel 10')
    expect(evos[1].evoLabel).toContain('(Alola)')
    expect(evos[2].evoLabel).not.toContain('(')
    expect(evos[0].parentInternalName).toBe('ALPHA')
  })

  it('should resolve a species named Mega as a mega form even as an evolution', async () => {
    installApi(['ALPHA', 'GAMMA'])
    const nodes = await engine.buildAnilNodes('ALPHA', true, new Map([['ALPHA', 'alpha'], ['GAMMA', 'gamma']]))
    const gamma = nodes.find(n => n.internalName === 'GAMMA')!
    expect(gamma.isMega).toBe(false)
    expect(gamma.sprite).toBe('https://front')
    expect(gamma.genderRate).toBe(8)
  })

  it('should use game data only for species missing from PokéAPI', async () => {
    installApi([])
    const nodes = await engine.buildAnilNodes('ALPHA', true, new Map())
    const alpha = nodes[0]
    expect(alpha).toMatchObject({ isCustom: true, dexNum: null, genderRate: 4, weightKg: '0.0', speciesSlug: 'alpha' })
    const beta = nodes.find(n => n.internalName === 'BETA' && n.stageKind === 'evo')!
    expect(beta.genderRate).toBe(4)
    const gamma = nodes.find(n => n.internalName === 'GAMMA')!
    expect(gamma.genderRate).toBe(8)
  })

  it('should stop on cyclic evolution lines', async () => {
    installApi([])
    const nodes = await engine.buildAnilNodes('DELTA', true, new Map())
    expect(nodes.filter(n => n.stageKind !== 'mega').map(n => n.internalName)).toEqual(['DELTA', 'ALPHA', 'BETA', 'GAMMA'])
  })
})
