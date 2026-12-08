import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyDraftChanges, applyRecommendedSets, downloadBytes, type DraftLike } from '../../../src/lib/saveEditor'
import { collectPokemon, ivarGet, load, symOrStr, asInt } from '../../../src/lib/marshalCodec.mjs'
import { arr, hash, marshal, obj, str, sym, type MNode } from '../../__mocks__/marshalBytes'

vi.mock('../../../src/lib/recommendedSet', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../src/lib/recommendedSet')>()
  const viable: Awaited<ReturnType<typeof actual.recommendedSetFor>> = {
    source: 'template', tier: 'viable', referenceFrom: null, megaFormName: null,
    base: [60, 60, 60, 60, 60, 60], evs: [0, 252, 0, 0, 4, 252], ivs: [31, 31, 31, 31, 31, 31],
    moves: [{ id: 'TACKLE', pp: 35 }], nature: 'ADAMANT', item: 'LEFTOVERS', ability: 'OVERGROW'
  }
  return {
    ...actual,
    recommendedSetFor: (name: string, opts?: Parameters<typeof actual.recommendedSetFor>[1]) =>
      name === 'VIABLEMON' ? Promise.resolve(viable) : actual.recommendedSetFor(name, opts)
  }
})

const STAT_KEYS = ['HP', 'ATTACK', 'DEFENSE', 'SPECIAL_ATTACK', 'SPECIAL_DEFENSE', 'SPEED']
const statHash = (values: number[]): MNode => hash(STAT_KEYS.map((k, i) => [sym(k), values[i]] as [MNode, MNode]))
const move = (id: string): MNode => obj('Pokemon::Move', { '@id': sym(id), '@ppup': 0, '@pp': 10 })

interface MonOptions {
  level?: MNode
  nature?: MNode
  natureForStats?: MNode
  withStats?: boolean
  evs?: MNode
  ivs?: MNode
  moves?: MNode
  pid?: number
  ability?: string
  nickname?: MNode
}

const pick = <K extends keyof MonOptions>(o: MonOptions, key: K, fallback: MNode): MNode =>
  (key in o ? o[key] : fallback) as MNode

function mon(species: string, o: MonOptions = {}): MNode {
  const ivars: Record<string, MNode> = {
    '@species': sym(species),
    '@level': pick(o, 'level', 50),
    '@nature': pick(o, 'nature', sym('HARDY')),
    '@name': pick(o, 'nickname', null),
    '@shiny': true,
    '@ability': sym(o.ability ?? 'OVERGROW'),
    '@iv': pick(o, 'ivs', statHash([0, 0, 0, 0, 0, 0])),
    '@ev': pick(o, 'evs', statHash([0, 0, 0, 0, 0, 0])),
    '@moves': pick(o, 'moves', arr(move('TACKLE')))
  }
  if (o.natureForStats !== undefined) ivars['@nature_for_stats'] = o.natureForStats
  if (o.pid !== undefined) ivars['@personalID'] = o.pid
  if (o.withStats !== false) {
    Object.assign(ivars, { '@hp': 1, '@totalhp': 1, '@attack': 1, '@defense': 1, '@spatk': 1, '@spdef': 1, '@speed': 1 })
  }
  return obj('Pokemon', ivars)
}

function save(party: MNode[], boxes: MNode[][] = []): Uint8Array {
  const storage = obj('PokemonStorage', {
    '@boxes': arr(...boxes.map((list, i) => obj('PokemonBox', { '@name': str(`Caja ${i + 1}`), '@pokemon': arr(...list) })))
  })
  return marshal(obj('Save', { '@party': arr(...party), '@storage': storage }))
}

const draft = (instanceKey: string, speciesId: string, over: Partial<DraftLike['recommendedSet']> = {}): DraftLike => ({
  instanceKey,
  speciesId,
  selectedFormId: '',
  recommendedSet: {
    source: 'template', tier: 'optimo', referenceFrom: null, megaFormName: null,
    base: [60, 60, 60, 60, 60, 60], evs: [0, 252, 0, 0, 4, 252], ivs: [31, 31, 31, 31, 31, 31],
    moves: [{ id: 'TACKLE', pp: 35 }], nature: 'ADAMANT', item: 'LEFTOVERS', ability: 'OVERGROW', ...over
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('applyRecommendedSets skip reasons', () => {
  it('should skip species without a recommended set and report why', async () => {
    const result = await applyRecommendedSets(save([mon('NOTASPECIES'), mon('BULBASAUR')]), { includeNatureItemAbility: false, onlyOptimo: false })
    const skipped = result.records.find(r => r.species === 'NOTASPECIES')!
    expect(skipped).toMatchObject({ applied: false, skippedReason: 'sin set en el catálogo', tier: '—' })
    expect(result.totals).toMatchObject({ mons: 2, applied: 1, skipped: 1 })
  })

  it('should skip Pokémon whose recommended tier is not optimal when asked to', async () => {
    const result = await applyRecommendedSets(save([mon('VIABLEMON')]), { includeNatureItemAbility: false, onlyOptimo: true })
    expect(result.records[0]).toMatchObject({ tier: 'viable', applied: false, skippedReason: 'no es óptimo' })
    expect(result.totals).toMatchObject({ mons: 1, applied: 0, skipped: 1 })

    const permissive = await applyRecommendedSets(save([mon('VIABLEMON')]), { includeNatureItemAbility: false, onlyOptimo: false })
    expect(permissive.records[0]).toMatchObject({ tier: 'viable', applied: true, skippedReason: null })
    expect(permissive.totals.applied).toBe(1)
  })

  it('should skip Pokémon whose EVs or IVs cannot be read', async () => {
    const noEv = mon('BULBASAUR', { evs: null })
    const noIv = mon('IVYSAUR', { ivs: 5 })
    const result = await applyRecommendedSets(save([noEv, noIv]), { includeNatureItemAbility: false, onlyOptimo: false })
    expect(result.records.map(r => r.skippedReason)).toEqual(['no se pudo leer @ev/@iv', 'no se pudo leer @ev/@iv'])
    expect(result.totals.applied).toBe(0)
  })
})

describe('applyRecommendedSets record details', () => {
  it('should report nickname, shiny flag, level and the current nature of each Pokémon', async () => {
    const pokemon = mon('BULBASAUR', { nickname: str('Bulbi'), natureForStats: sym('bold'), level: 12 })
    const result = await applyRecommendedSets(save([pokemon]), { includeNatureItemAbility: false, onlyOptimo: false })
    expect(result.records[0]).toMatchObject({ nickname: 'Bulbi', shiny: true, level: 12, natureCurrent: 'BOLD', inParty: true })
  })

  it('should default to level 100 and HARDY when the Pokémon has no level or nature', async () => {
    const pokemon = mon('BULBASAUR', { level: null, nature: null })
    const result = await applyRecommendedSets(save([pokemon]), { includeNatureItemAbility: false, onlyOptimo: false })
    expect(result.records[0]).toMatchObject({ level: 100, natureCurrent: 'HARDY' })
  })

  it('should keep the Pokémon without a moves array and without stored stats readable', async () => {
    const pokemon = mon('BULBASAUR', { moves: null, withStats: false })
    const result = await applyRecommendedSets(save([pokemon]), { includeNatureItemAbility: true, onlyOptimo: false })
    expect(result.records[0].applied).toBe(true)
    expect(result.records[0].movesBefore).toEqual([])
    expect(result.records[0].statsBefore).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('should list moves of a Pokémon that already has several', async () => {
    const pokemon = mon('BULBASAUR', { moves: arr(move('TACKLE'), move('GROWL'), obj('Odd', {})) })
    const result = await applyRecommendedSets(save([pokemon]), { includeNatureItemAbility: false, onlyOptimo: false })
    expect(result.records[0].movesBefore).toEqual(['TACKLE', 'GROWL'])
  })

  it('should locate Pokémon in boxes with their box name and slot', async () => {
    const result = await applyRecommendedSets(save([], [[null, mon('BULBASAUR')]]), { includeNatureItemAbility: false, onlyOptimo: false })
    expect(result.records[0]).toMatchObject({ inParty: false, boxName: 'Caja 1', slot: 1 })
  })

  it('should compute stats for neutral and nature-modified spreads', async () => {
    const neutral = await applyRecommendedSets(save([mon('BULBASAUR')]), { includeNatureItemAbility: false, onlyOptimo: false })
    const modified = await applyRecommendedSets(save([mon('BULBASAUR')]), { includeNatureItemAbility: true, onlyOptimo: false })
    expect(neutral.records[0].statsAfter[0]).toBeGreaterThan(1)
    expect(modified.records[0].natureApplied).toBe(true)
    const natureKey = modified.records[0].natureWanted
    expect(natureKey).toBeTruthy()
  })
})

describe('applyDraftChanges matching', () => {
  it('should match team Pokémon by species for team location keys and never claim one twice', () => {
    const bytes = save([mon('BULBASAUR'), mon('BULBASAUR')])
    const result = applyDraftChanges(bytes, [draft('loc:team:0', 'BULBASAUR'), draft('loc:team:1', 'BULBASAUR'), draft('loc:team:2', 'BULBASAUR')])
    expect(result.records.map(r => [r.applied, r.location])).toEqual([[true, 'Equipo'], [true, 'Equipo'], [false, '—']])
    expect(result.records[2].skippedReason).toBe('no se encontró el ejemplar en la partida')
    expect(result.applied).toBe(2)
  })

  it('should never let a location fallback claim a Pokémon that has a personal id', () => {
    const bytes = save([mon('BULBASAUR'), mon('PIKACHU', { pid: 7 }), mon('PIKACHU')])
    const result = applyDraftChanges(bytes, [draft('loc:team:BULBASAUR', 'BULBASAUR'), draft('loc:team:PIKACHU', 'PIKACHU')])
    expect(result.records.map(r => r.applied)).toEqual([true, true])
    const evs = collectPokemon(load(result.output)).map(m => ivarGet(m.node, '@ev'))
    const untouched = collectPokemon(load(bytes)).map(m => ivarGet(m.node, '@ev'))
    expect(evs[1]).toEqual(untouched[1])
    expect(evs[2]).not.toEqual(untouched[2])
  })

  it('should match box Pokémon by box and slot and describe their location', () => {
    const bytes = save([], [[null, mon('BULBASAUR')]])
    const result = applyDraftChanges(bytes, [draft('loc:box0:1:x', 'BULBASAUR')])
    expect(result.records[0]).toMatchObject({ applied: true, location: 'Caja 1 · 2' })
  })

  it('should skip keys it cannot interpret and personal ids that are not in the save', () => {
    const bytes = save([mon('BULBASAUR', { pid: 5 })])
    const result = applyDraftChanges(bytes, [draft('weird', 'BULBASAUR'), draft('pid:999', 'BULBASAUR'), draft('loc:box9:9:x', 'BULBASAUR')])
    expect(result.records.every(r => !r.applied)).toBe(true)
    expect(result.applied).toBe(0)
    expect(result.verified).toBe(true)
  })

  it('should label a draft without a selected form as the current form', () => {
    const result = applyDraftChanges(save([mon('BULBASAUR', { pid: 1 })]), [draft('pid:1', 'BULBASAUR')])
    expect(result.records[0].formTo).toBe('Forma actual')
    const withForm = applyDraftChanges(save([mon('BULBASAUR', { pid: 1 })]), [{ ...draft('pid:1', 'BULBASAUR'), selectedFormId: 'Mega' }])
    expect(withForm.records[0].formTo).toBe('Mega')
  })

  it('should write the set without nature, item or ability when the set has none', () => {
    const bytes = save([mon('BULBASAUR', { pid: 1, natureForStats: sym('BOLD') })])
    const result = applyDraftChanges(bytes, [draft('pid:1', 'BULBASAUR', { nature: null, item: null, ability: null })])
    const node = collectPokemon(load(result.output))[0].node
    expect(symOrStr(ivarGet(node, '@nature'))).toBe('HARDY')
    expect(result.verified).toBe(true)
  })

  it('should keep the stored ability index untouched for an ability the species does not have', () => {
    const bytes = save([mon('BULBASAUR', { pid: 1 })])
    const result = applyDraftChanges(bytes, [draft('pid:1', 'BULBASAUR', { ability: 'NOTANABILITY' })])
    const node = collectPokemon(load(result.output))[0].node
    expect(symOrStr(ivarGet(node, '@ability'))).toBe('NOTANABILITY')
    expect(ivarGet(node, '@ability_index')).toBeUndefined()
  })

  it('should use the nature already stored when the set brings none', () => {
    const bytes = save([mon('BULBASAUR', { pid: 1, level: null, nature: sym('BOLD'), natureForStats: null })])
    const result = applyDraftChanges(bytes, [draft('pid:1', 'BULBASAUR', { nature: null })])
    expect(asInt(ivarGet(collectPokemon(load(result.output))[0].node, '@totalhp'))).toBeGreaterThan(1)
  })

  it('should set the ability index when the species has the ability', () => {
    const bytes = save([mon('BULBASAUR', { pid: 1 })])
    const result = applyDraftChanges(bytes, [draft('pid:1', 'BULBASAUR', { ability: 'OVERGROW' })])
    expect(asInt(ivarGet(collectPokemon(load(result.output))[0].node, '@ability_index'))).toBe(0)
  })
})

describe('downloadBytes', () => {
  it('should create a download link for the bytes and release the URL later', () => {
    vi.useFakeTimers()
    const createObjectURL = vi.fn(() => 'blob:fake')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    downloadBytes(new Uint8Array([1, 2, 3]), 'save.rxdata')
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0]
    expect(blob.size).toBe(3)
    expect(click).toHaveBeenCalledTimes(1)
    expect(document.querySelector('a[download]')).toBeNull()
    expect(revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake')
    vi.useRealTimers()
  })
})
