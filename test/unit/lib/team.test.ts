import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POKEAPI } from '../../../src/lib/constants'
import type { FoundPokemon, MarshalUserObject } from '../../../src/lib/marshal'

type Team = typeof import('../../../src/lib/team')

const relations = {
  damage_relations: { double_damage_from: [{ name: 'fire' }], half_damage_from: [], no_damage_from: [], double_damage_to: [{ name: 'water' }] }
}

function installApi(known: Record<string, string>) {
  const respond = (status: number, body: unknown) => ({ ok: status === 200, status, json: async () => body })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === `${POKEAPI}/pokemon-species?limit=2000`) return respond(200, { results: Object.values(known).map(name => ({ name })) })
    const species = url.match(/pokemon-species\/(.+)$/)
    if (species && Object.values(known).includes(species[1])) {
      return respond(200, { id: 1, name: species[1], varieties: [{ is_default: true, pokemon: { name: species[1], url: `https://p/${species[1]}` } }] })
    }
    if (url.startsWith('https://p/')) return respond(200, { sprites: { other: { 'official-artwork': { front_default: 'https://art' } }, front_default: 'https://front' } })
    if (url.includes('/type/')) return respond(200, relations)
    return respond(404, null)
  }))
}

const found = (ivars: Record<string, unknown>, over: Partial<FoundPokemon> = {}): FoundPokemon => ({
  obj: { __class: 'Pokemon', __ivars: ivars } as MarshalUserObject,
  inParty: true,
  boxIndex: null,
  boxName: null,
  boxSlot: null,
  ...over
})

let team: Team

beforeEach(async () => {
  vi.resetModules()
  team = await import('../../../src/lib/team')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchTeamSummary', () => {
  it('should return null for species Añil does not know', async () => {
    installApi({})
    expect(await team.fetchTeamSummary(found({ '@species': 'NOTASPECIES' }))).toBeNull()
    expect(await team.fetchTeamSummary(found({}))).toBeNull()
  })

  it('should describe a Pokémon known to PokéAPI with its official artwork', async () => {
    installApi({ BULBASAUR: 'bulbasaur' })
    const summary = await team.fetchTeamSummary(found({
      '@species': 'BULBASAUR', '@form': 2, '@name': 'Bulbi', '@level': 17, '@shiny': true, '@poke_ball': 'ULTRABALL'
    }, { inParty: false, boxIndex: 3, boxName: 'Caja 4', boxSlot: 7 }))
    expect(summary).toMatchObject({
      internalName: 'BULBASAUR', form: 2, dexNum: 1, displayName: 'Bulbasaur', nickname: 'Bulbi', sprite: 'https://art',
      level: 17, isShiny: true, speciesSlug: 'bulbasaur', isCustom: false, ballId: 'ULTRABALL',
      inParty: false, boxIndex: 3, boxName: 'Caja 4', boxSlot: 7
    })
    expect(summary?.types).toEqual(['grass', 'poison'])
    expect(summary?.ballLabel).not.toBe('Poké Ball')
  })

  it('should use game sprites and defaults for Pokémon missing from PokéAPI', async () => {
    installApi({})
    const summary = await team.fetchTeamSummary(found({ '@species': 'BULBASAUR' }))
    expect(summary).toMatchObject({
      dexNum: null, sprite: '/anil-sprites/bulbasaur.png', speciesSlug: 'bulbasaur', isCustom: true,
      nickname: null, level: '—', isShiny: false, ballId: null, ballLabel: 'Poké Ball', form: 0
    })
  })

  it('should fall back to the front sprite or an empty sprite when there is no artwork', async () => {
    installApi({ BULBASAUR: 'bulbasaur' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const respond = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
      if (url.includes('pokemon-species?')) return respond({ results: [{ name: 'bulbasaur' }] })
      if (url.includes('pokemon-species/')) return respond({ id: 1, name: 'bulbasaur', varieties: [{ is_default: true, pokemon: { name: 'b', url: 'https://p/b' } }] })
      return respond({ sprites: { front_default: 'https://front' } })
    }))
    expect((await team.fetchTeamSummary(found({ '@species': 'BULBASAUR' })))?.sprite).toBe('https://front')
    vi.resetModules()
    team = await import('../../../src/lib/team')
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const respond = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
      if (url.includes('pokemon-species?')) return respond({ results: [{ name: 'bulbasaur' }] })
      if (url.includes('pokemon-species/')) return respond({ id: 1, name: 'bulbasaur', varieties: [{ is_default: true, pokemon: { name: 'b', url: 'https://p/b' } }] })
      return respond({})
    }))
    expect((await team.fetchTeamSummary(found({ '@species': 'BULBASAUR' })))?.sprite).toBe('')
  })
})

describe('fetchTeamDetail', () => {
  const move = (id: string, pp: number, ppup: number): MarshalUserObject => ({ __class: 'Pokemon::Move', __ivars: { '@id': id, '@pp': pp, '@ppup': ppup } })

  async function summaryOf(ivars: Record<string, unknown>) {
    installApi({})
    const summary = await team.fetchTeamSummary(found({ '@species': 'BULBASAUR', ...ivars }))
    return summary!
  }

  it('should translate the stored fields of a fully described Pokémon', async () => {
    const summary = await summaryOf({
      '@nature': 'ADAMANT', '@gender': 0, '@item': 'LEFTOVERS', '@poke_ball': 'ULTRABALL', '@ability': 'OVERGROW',
      '@status': 'BURN', '@owner': { __class: 'Owner', __ivars: { '@name': 'Ash' } }, '@happiness': 200, '@obtain_level': 5, '@exp': 1234,
      '@totalhp': 120, '@attack': 90, '@defense': 80, '@spatk': 70, '@spdef': 60, '@speed': 50,
      '@ev': { HP: 252, SPEED: 252, ATTACK: 4 }, '@iv': { HP: 31, ATTACK: 30 },
      '@moves': [move('TACKLE', 20, 3), move('NOTAMOVE', 1, 0), null, { __class: 'X' }]
    })
    const detail = await team.fetchTeamDetail(summary)
    expect(detail).toMatchObject({
      genus: 'Semilla', natureLabel: 'Firme (Adamant)', natureKey: 'ADAMANT', genderLabel: '♂ Macho',
      abilityLabel: 'Espesura', abilityId: 'OVERGROW', itemLabel: 'Restos', itemId: 'LEFTOVERS',
      ballId: 'ULTRABALL', statusLabel: 'Quemado', happiness: 200, originalTrainer: 'Ash', obtainLevel: 5, exp: 1234,
      statsArr: [120, 90, 80, 70, 60, 50], evs: [252, 4, 0, 0, 0, 252], ivs: [31, 30, 0, 0, 0, 0], evTotal: 508
    })
    expect(detail.weightKg).toBe('6.9')
    expect(detail.heightM).toBe('0.7')
    expect(detail.baseStats).toHaveLength(6)
    expect(detail.currentMoves).toHaveLength(1)
    expect(detail.currentMoves[0]).toMatchObject({ name: 'TACKLE', currentPp: 20 })
    expect(detail.currentMoves[0].maxPp).toBe(Math.floor(35 + 35 * 0.2 * 3))
    expect(Object.fromEntries(detail.matchups.weak)).toEqual(expect.objectContaining({ fire: 4 }))
  })

  it('should show placeholders for a Pokémon without stored data', async () => {
    const detail = await team.fetchTeamDetail(await summaryOf({}))
    expect(detail).toMatchObject({
      natureLabel: '—', natureKey: undefined, genderLabel: '—', abilityLabel: '—', abilityId: undefined,
      itemLabel: 'Ninguno', itemId: undefined, statusLabel: 'Sin problemas de estado', happiness: null,
      originalTrainer: null, obtainLevel: null, exp: 0, statsArr: [0, 0, 0, 0, 0, 0], evs: [0, 0, 0, 0, 0, 0],
      ivs: [0, 0, 0, 0, 0, 0], evTotal: 0, currentMoves: [], ballLabel: 'Poké Ball'
    })
  })

  it('should keep unknown natures, abilities and statuses readable', async () => {
    const detail = await team.fetchTeamDetail(await summaryOf({
      '@nature': 'WEIRDNATURE', '@ability': 'NOT_AN_ABILITY', '@status': 'STRANGE_STATUS', '@hp': 33, '@gender': 9
    }))
    expect(detail).toMatchObject({ natureLabel: 'WEIRDNATURE', abilityLabel: 'Not_an_ability', statusLabel: 'Strange_status', genderLabel: '—' })
    expect(detail.statsArr[0]).toBe(33)
  })

  it('should read the ball from the raw Pokémon when the summary has none', async () => {
    const summary = await summaryOf({})
    summary.raw.__ivars['@poke_ball'] = 'GREATBALL'
    const detail = await team.fetchTeamDetail(summary)
    expect(detail.ballId).toBe('GREATBALL')
    summary.ballLabel = ''
    summary.raw.__ivars['@poke_ball'] = undefined
    expect((await team.fetchTeamDetail(summary)).ballLabel).toBe('—')
  })
})

describe('fetchOptimalSet', () => {
  it('should compute a role based set and at most four moves from the real movepool', async () => {
    const result = await team.fetchOptimalSet('BULBASAUR', ['grass', 'poison'])
    expect(result.set.classification.role).toBeTruthy()
    expect(result.set.item).toBeTruthy()
    expect(result.movesChosen.length).toBeGreaterThan(0)
    expect(result.movesChosen.length).toBeLessThanOrEqual(4)
    expect(new Set(result.movesChosen.map(m => m.name)).size).toBe(result.movesChosen.length)
  })
})
