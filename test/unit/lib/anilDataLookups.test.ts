import { describe, expect, it } from 'vitest'
import {
  allAnilSpecies, anilMoveCategoryEs, anilSlugOverride, assertAnilSchema, evoMethodLabel,
  getAnilAbilityDetail, getAnilItemName, getAnilMove, getAnilMoveNumber, getAnilSpecies
} from '../../../src/lib/anilData'

describe('species and move lookups', () => {
  it('should find a species by internal name and return null for unknown ones', () => {
    expect(getAnilSpecies('PIKACHU')?.name).toBe('Pikachu')
    expect(getAnilSpecies('NOPE')).toBeNull()
    expect(Object.keys(allAnilSpecies()).length).toBeGreaterThan(900)
  })

  it('should find a move and its number or null when unknown', () => {
    const move = getAnilMove('THUNDERBOLT')
    expect(move?.type).toBe('electric')
    expect(getAnilMoveNumber('THUNDERBOLT')).toBeGreaterThan(0)
    expect(getAnilMove('NOPE')).toBeNull()
    expect(getAnilMoveNumber('NOPE')).toBeNull()
  })

  it('should resolve item names and fall back to the internal id', () => {
    expect(getAnilItemName('LEFTOVERS')).toBe('Restos')
    expect(getAnilItemName('NOTANITEM')).toBe('NOTANITEM')
  })

  it('should return the ability detail trimmed, or null for unknown ids', () => {
    const detail = getAnilAbilityDetail(' THICKFAT ')
    expect(detail?.name).toBe('Sebo')
    expect(detail?.description).toBeTruthy()
    expect(getAnilAbilityDetail('NOPE')).toBeNull()
  })

  it('should override the slug of the Nidoran species only', () => {
    expect(anilSlugOverride('NIDORANFE')).toBe('nidoran-f')
    expect(anilSlugOverride('nidoran_ma')).toBe('nidoran-m')
    expect(anilSlugOverride('PIKACHU')).toBeNull()
  })

  it('should translate move categories to Spanish and keep unknown ones', () => {
    expect(anilMoveCategoryEs('Physical')).toBe('Físico')
    expect(anilMoveCategoryEs('Special')).toBe('Especial')
    expect(anilMoveCategoryEs('Status')).toBe('Estado')
    expect(anilMoveCategoryEs('Other')).toBe('Other')
  })
})

describe('assertAnilSchema with explicit shapes', () => {
  it('should accept a complete shape', () => {
    expect(() => assertAnilSchema({ version: 2, sampleSpecies: { tutorMoves: [], eggMoves: [] } })).not.toThrow()
  })

  it('should name every missing field', () => {
    expect(() => assertAnilSchema({ version: 'x', sampleSpecies: null }))
      .toThrow('anil-schema: missing or invalid field(s): version, tutorMoves, eggMoves')
    expect(() => assertAnilSchema({ version: 2, sampleSpecies: { tutorMoves: [] } }))
      .toThrow('anil-schema: missing or invalid field(s): eggMoves')
  })
})

describe('evoMethodLabel', () => {
  it.each<[string, string | null, string]>([
    ['Level', '16', 'Evoluciona subiendo de nivel — nivel 16'],
    ['LevelMale', '20', 'Evoluciona subiendo de nivel (macho) — nivel 20'],
    ['LevelFemale', '20', 'Evoluciona subiendo de nivel (hembra) — nivel 20'],
    ['AttackGreater', '20', 'Evoluciona subiendo de nivel — nivel 20'],
    ['DefenseGreater', '20', 'Evoluciona subiendo de nivel — nivel 20'],
    ['AtkDefEqual', '20', 'Evoluciona subiendo de nivel — nivel 20'],
    ['Item', 'LEFTOVERS', 'Evoluciona con objeto — usando Restos'],
    ['Happiness', null, 'Evoluciona subiendo de nivel — felicidad alta'],
    ['HappinessDay', null, 'Evoluciona subiendo de nivel — felicidad alta, de día'],
    ['HappinessNight', null, 'Evoluciona subiendo de nivel — felicidad alta, de noche'],
    ['HappinessMoveType', null, 'Evoluciona subiendo de nivel — felicidad alta, conociendo cierto tipo de movimiento'],
    ['DayHoldItem', 'LEFTOVERS', 'Evoluciona subiendo de nivel — de día, llevando Restos'],
    ['NightHoldItem', 'LEFTOVERS', 'Evoluciona subiendo de nivel — de noche, llevando Restos'],
    ['TradeItem', 'LEFTOVERS', 'Evoluciona por intercambio — llevando Restos'],
    ['Trade', null, 'Evoluciona por intercambio'],
    ['TradeSpecies', 'PIKACHU', 'Evoluciona por intercambio — junto a un Pikachu'],
    ['TradeSpecies', 'NOPE', 'Evoluciona por intercambio — junto a un NOPE'],
    ['HasMove', null, 'Evoluciona subiendo de nivel — sabiendo cierto movimiento'],
    ['LocationMap', null, 'Evoluciona subiendo de nivel — en cierta zona'],
    ['LevelNight', '30', 'Evoluciona subiendo de nivel — nivel 30, de noche'],
    ['ItemFemale', 'LEFTOVERS', 'Evoluciona con objeto (hembra) — usando Restos'],
    ['Cascoon', '7', 'Evoluciona subiendo de nivel — nivel 7, según su naturaleza (hacia Cascoon)'],
    ['Silcoon', '7', 'Evoluciona subiendo de nivel — nivel 7, según su naturaleza (hacia Silcoon)'],
    ['Ninjask', '20', 'Evoluciona subiendo de nivel — nivel 20'],
    ['Shedinja', null, 'Aparece al evolucionar Nincada a Ninjask, con una Poké Ball libre en la mochila'],
    ['Mystery', '5', 'Evoluciona subiendo de nivel — Mystery 5'],
    ['Mystery', null, 'Evoluciona subiendo de nivel — Mystery']
  ])('should describe %s with %s', (method, param, expected) => {
    expect(evoMethodLabel(method, param)).toBe(expected)
  })

  it('should prefix level based methods with the source species when given', () => {
    expect(evoMethodLabel('AttackGreater', '20', 'Tyrogue')).toBe('Desde Tyrogue · subiendo de nivel — nivel 20')
  })
})
