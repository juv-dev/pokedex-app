import { describe, expect, it } from 'vitest'
import { heuristicToCardVM, templateMovesToDetails, toCardVM, TIER_LABEL } from '../../../src/lib/templateView'
import type { AlternativeSlot, CompetitiveSet, LoadedTemplateEntry, MoveDetail, TemplateGameData } from '../../../src/lib/types'
import type { AnilMoveData } from '../../../src/lib/anilData'

const moves: Record<string, Partial<AnilMoveData>> = {
  EARTHQUAKE: { name: 'Terremoto', type: 'ground', category: 'Physical', power: 100, accuracy: 100, pp: 10 },
  GROWL: { name: 'Gruñido', type: 'normal', category: 'Status', power: null, accuracy: null, pp: null },
  WEIRD: { name: 'Raro', type: 'ghost', category: 'Other', power: 0, accuracy: 0, pp: 5 }
}

const gameData: TemplateGameData = {
  species: () => null,
  move: id => (moves[id] as AnilMoveData | undefined) ?? null,
  abilityName: id => (id === 'THICKFAT' ? 'Sebo' : null),
  itemName: id => (id === 'LEFTOVERS' ? 'Restos' : null),
  legalMovepool: () => new Set(),
  natureKeys: new Set(),
  roleIds: new Set()
}

const entry = (over: Partial<LoadedTemplateEntry> = {}): LoadedTemplateEntry => ({
  role: 'sweeper-physical',
  isPrimary: true,
  confidence: 'optimo',
  ability: 'THICKFAT',
  item: 'LEFTOVERS',
  nature: 'ADAMANT',
  evs: [0, 252, 0, 0, 4, 252],
  ivs: [31, 31, 31, 31, 31, 31],
  moves: ['EARTHQUAKE', 'UNKNOWNMOVE'],
  justification: 'because',
  alternatives: [],
  effectiveConfidence: 'optimo',
  downgraded: false,
  reasons: [],
  ...over
} as unknown as LoadedTemplateEntry)

describe('templateMovesToDetails', () => {
  it('should describe known moves and fall back to safe defaults for unknown ones', () => {
    const details = templateMovesToDetails(['EARTHQUAKE', 'GROWL', 'WEIRD', 'NOPE'], gameData)
    expect(details.map(d => [d.name, d.label, d.damage_class, d.type, d.power, d.accuracy, d.pp])).toEqual([
      ['EARTHQUAKE', 'Terremoto', 'physical', 'ground', 100, 100, 10],
      ['GROWL', 'Gruñido', 'status', 'normal', null, null, undefined],
      ['WEIRD', 'Raro', 'status', 'ghost', 0, 0, 5],
      ['NOPE', 'NOPE', 'status', 'normal', null, null, undefined]
    ])
  })
})

describe('toCardVM', () => {
  it('should build the card with displayed ability, item, nature and numbered moves', () => {
    const card = toCardVM(entry(), gameData)
    expect(card).toMatchObject({
      tier: 'optimo', tierLabel: TIER_LABEL.optimo, roleId: 'sweeper-physical', natureKey: 'ADAMANT',
      bannerText: '', note: '', isPrimary: true, moveIds: ['EARTHQUAKE', 'UNKNOWNMOVE'], justification: 'because'
    })
    expect(card.abilityDisplay).toMatch(/^Sebo/)
    expect(card.itemDisplay).toMatch(/^Restos/)
    expect(card.natureDisplay).toMatch(/\(n\.º \d+\)$/)
    expect(card.moves[0]).toMatch(/^Terremoto/)
    expect(card.moves[1]).toBe('UNKNOWNMOVE')
  })

  it('should show a banner for templates downgraded to pending validation', () => {
    const card = toCardVM(entry({ effectiveConfidence: 'pendiente' }), gameData)
    expect(card.tier).toBe('pendiente')
    expect(card.bannerText).toBe('Plantilla degradada a pendiente de validación por la revisión automática.')
  })

  it('should keep unknown ability, item and nature ids as they are', () => {
    const card = toCardVM(entry({ ability: 'MYSTERY', item: 'MYSTERYITEM', nature: 'weird' as never }), gameData)
    expect(card.abilityDisplay).toBe('MYSTERY')
    expect(card.itemDisplay).toBe('MYSTERYITEM')
    expect(card.natureDisplay).toBe('weird')
    expect(card.natureKey).toBe('WEIRD')
  })

  it('should show an empty ability when the template has none and an empty nature key without nature', () => {
    const card = toCardVM(entry({ ability: '', nature: '' as never }), gameData)
    expect(card.abilityDisplay).toBe('')
    expect(card.natureKey).toBe('')
  })

  it('should describe every kind of alternative with its slot label and replaced move', () => {
    const alternatives = [
      { slot: 'ability', value: 'THICKFAT', note: 'a' },
      { slot: 'item', value: 'LEFTOVERS', note: 'b' },
      { slot: 'nature', value: 'ADAMANT', note: 'c' },
      { slot: 'move', value: 'EARTHQUAKE', note: 'd', replaces: 'GROWL' }
    ] as { slot: AlternativeSlot; value: string; note: string; replaces?: string }[]
    const card = toCardVM(entry({ alternatives }), gameData)
    expect(card.alternatives.map(a => a.slotLabel)).toEqual(['Habilidad', 'Objeto', 'Naturaleza', 'Movimiento'])
    expect(card.alternatives[0].valueDisplay).toMatch(/^Sebo/)
    expect(card.alternatives[1].valueDisplay).toMatch(/^Restos/)
    expect(card.alternatives[2].valueDisplay).toMatch(/^Firme/)
    expect(card.alternatives[3].valueDisplay).toMatch(/^Terremoto/)
    expect(card.alternatives[3].replacesDisplay).toMatch(/^Gruñido/)
    expect(card.alternatives[0].replacesDisplay).toBeUndefined()
    expect(card.alternatives[3].note).toBe('d')
  })
})

describe('heuristicToCardVM', () => {
  const set = (over: Partial<CompetitiveSet> = {}): CompetitiveSet => ({
    classification: { role: 'breaker-special', mainOffense: 'special-attack', baseSpeed: 60 },
    nature: 'Modesta (n.º 15)',
    natureKey: 'modest',
    evs: '',
    evsArray: [252, 0, 0, 252, 4, 0],
    ivs: '',
    ivsArray: [31, 0, 31, 31, 31, 31],
    item: 'Gafas Elección',
    ability: { id: 'THICKFAT', name: 'Sebo' },
    ...over
  })
  const chosen: MoveDetail[] = [
    { name: 'EARTHQUAKE', label: 'Terremoto', type: 'ground', damage_class: 'physical', power: 100, accuracy: 100 },
    { name: 'GROWL', label: '', type: 'normal', damage_class: 'status', power: null, accuracy: null }
  ]

  it('should build the automatic card from the computed set', () => {
    const card = heuristicToCardVM(set(), chosen, gameData)
    expect(card).toMatchObject({
      tier: 'auto', tierLabel: 'Calculado', roleId: 'breaker-special', itemDisplay: 'Gafas Elección',
      natureDisplay: 'Modesta (n.º 15)', natureKey: 'MODEST', moves: ['Terremoto', 'GROWL'],
      moveIds: ['EARTHQUAKE', 'GROWL'], isPrimary: false, alternatives: [], justification: '', bannerText: ''
    })
    expect(card.abilityDisplay).toMatch(/^Sebo/)
    expect(card.note).toBe('Set calculado automáticamente a partir de stats base y movepool real.')
  })

  it('should take the ability from the fallback when the set has none', () => {
    const noAbility = set({ ability: { id: '', name: '' } })
    expect(heuristicToCardVM(noAbility, chosen, gameData, { id: 'THICKFAT' }).abilityDisplay).toMatch(/^Sebo/)
    expect(heuristicToCardVM(noAbility, chosen, gameData, { label: 'THICKFAT' }).abilityDisplay).toMatch(/^Sebo/)
    expect(heuristicToCardVM(noAbility, chosen, gameData, {}).abilityDisplay).toBe('')
    expect(heuristicToCardVM(noAbility, chosen, gameData).abilityDisplay).toBe('')
  })

  it('should leave the nature key empty when the set has no key', () => {
    expect(heuristicToCardVM(set({ natureKey: '' }), chosen, gameData).natureKey).toBe('')
  })
})
