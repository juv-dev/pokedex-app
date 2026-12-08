import { describe, expect, it } from 'vitest'
import {
  classifyRole, computeSet, movesDetailedFromPool, natureKeyForRole, pickAbility, pickItem, pickMoveset
} from '../../../src/lib/engine'
import type { MoveDetail, Role, StatMap } from '../../../src/lib/types'
import type { AnilMoveData } from '../../../src/lib/anilData'

const mv = (name: string, type: string, damage_class: MoveDetail['damage_class'], power: number | null = 80, accuracy: number | null = 100): MoveDetail =>
  ({ name, label: name, type, damage_class, power, accuracy })

const names = (moves: MoveDetail[]) => moves.map(m => m.name)

describe('pickMoveset without a STAB move', () => {
  const types = ['fire']
  const water = mv('WATERA', 'water', 'physical', 80)
  const grass = mv('GRASSA', 'grass', 'physical', 70)

  it('should fall back to the strongest damaging move when no move shares the type', () => {
    const set = pickMoveset([water, grass], types, 'breaker-physical', 'attack', 'Restos')
    expect(names(set)).toEqual(['WATERA', 'GRASSA'])
    expect(set[0].stab).toBe(false)
  })

  it('should complete the set with off-category damaging moves up to four', () => {
    const offA = mv('SPECA', 'electric', 'special', 90)
    const offB = mv('SPECB', 'ice', 'special', 85)
    const offC = mv('SPECC', 'dark', 'special', 60)
    const set = pickMoveset([water, grass, offA, offB, offC], types, 'breaker-physical', 'attack', 'Restos')
    expect(names(set)).toEqual(['WATERA', 'GRASSA', 'SPECA', 'SPECB'])
  })

  it('should return no moves when there is no move at all', () => {
    expect(pickMoveset([], types, 'sweeper-physical', 'attack', 'Restos')).toEqual([])
  })

  it('should return no damaging move when the pool only has status moves for a non-wall role', () => {
    const set = pickMoveset([mv('GROWL', 'normal', 'status', null)], types, 'mixed', 'attack', 'Restos')
    expect(set).toEqual([])
  })

  it('should add a second move of the same type as coverage when nothing else is left', () => {
    const fireA = mv('FIREA', 'fire', 'physical', 90)
    const fireB = mv('FIREB', 'fire', 'physical', 60)
    const set = pickMoveset([fireA, fireB], types, 'breaker-physical', 'attack', 'Restos')
    expect(names(set)).toEqual(['FIREA', 'FIREB'])
    expect(set.every(m => m.stab)).toBe(true)
  })

  it('should add a boost and a recovery move for a setup role when there is room', () => {
    const fire = mv('FIREA', 'fire', 'physical', 90)
    const set = pickMoveset(
      [fire, mv('SWORDSDANCE', 'normal', 'status', null), mv('ROOST', 'flying', 'status', null)],
      types, 'sweeper-physical', 'attack', 'Restos'
    )
    expect(names(set)).toEqual(['FIREA', 'SWORDSDANCE', 'ROOST'])
    expect(set[1].isBoost).toBe(true)
    expect(set[2].isRecovery).toBe(true)
  })

  it('should use special boosts for special attackers', () => {
    const set = pickMoveset(
      [mv('FIREB', 'fire', 'special', 90), mv('NASTYPLOT', 'dark', 'status', null)],
      types, 'sweeper-special', 'special-attack', 'Restos'
    )
    expect(names(set)).toEqual(['FIREB', 'NASTYPLOT'])
  })

  it('should score inaccurate moves lower than accurate ones', () => {
    const set = pickMoveset(
      [mv('SHAKY', 'water', 'physical', 100, 50), mv('STEADY', 'grass', 'physical', 90, 100)],
      ['fire'], 'breaker-physical', 'attack', 'Restos'
    )
    expect(set[0].name).toBe('STEADY')
  })

  it('should rank moves that have power first and fill with powerless ones last', () => {
    const set = pickMoveset(
      [mv('NOPOWER', 'water', 'physical', null, null), mv('POWER', 'water', 'physical', 40, null)],
      ['fire'], 'breaker-physical', 'attack', 'Restos'
    )
    expect(names(set)).toEqual(['POWER', 'NOPOWER'])
  })
})

describe('pickMoveset for walls', () => {
  it('should prefer hazards, recovery and utility moves and then fill with status moves', () => {
    const set = pickMoveset(
      [mv('GROWL', 'normal', 'status', null), mv('LEECHSEED', 'grass', 'status', null), mv('WRAP', 'normal', 'status', null)],
      ['grass'], 'wall-physical', 'attack', 'Restos'
    )
    expect(names(set)).toEqual(['GROWL', 'LEECHSEED', 'WRAP'])
    expect(set.every(m => m.isUtility)).toBe(true)
  })

  it('should take one hazard, one recovery and one control move', () => {
    const set = pickMoveset(
      [mv('EARTHQUAKE', 'ground', 'physical', 100), mv('SPIKES', 'ground', 'status', null), mv('WISH', 'normal', 'status', null), mv('TOXIC', 'poison', 'status', null)],
      ['ground'], 'wall-special', 'special-attack', 'Restos'
    )
    expect(names(set)).toEqual(['EARTHQUAKE', 'SPIKES', 'WISH', 'TOXIC'])
    expect([set[1].isHazard, set[2].isRecovery, set[3].isUtility]).toEqual([true, true, true])
  })

  it('should fill the remaining slots with coverage damage', () => {
    const set = pickMoveset(
      [mv('EARTHQUAKE', 'ground', 'physical', 100), mv('ROCKA', 'rock', 'physical', 90), mv('ICEA', 'ice', 'physical', 80)],
      ['ground'], 'wall-physical', 'attack', 'Restos'
    )
    expect(names(set)).toEqual(['EARTHQUAKE', 'ROCKA', 'ICEA'])
  })
})

describe('pickMoveset for choice items', () => {
  it('should pick STAB, coverage and a pivot move', () => {
    const set = pickMoveset(
      [mv('FIREA', 'fire', 'physical', 90), mv('ROCKA', 'rock', 'physical', 80), mv('UTURN', 'bug', 'physical', 70)],
      ['fire'], 'breaker-physical', 'attack', 'Banda Elección'
    )
    expect(names(set)).toContain('FIREA')
    expect(names(set)).toContain('UTURN')
    expect(set.length).toBeLessThanOrEqual(4)
  })

  it('should add a pivot status-less fallback and off-category moves when needed', () => {
    const set = pickMoveset(
      [mv('FIREA', 'fire', 'physical', 90), mv('SPECA', 'water', 'special', 80), mv('GROWL', 'normal', 'status', null)],
      ['fire'], 'breaker-physical', 'attack', 'Gafas Elección'
    )
    expect(names(set)).toEqual(['FIREA', 'SPECA'])
  })
})

describe('movesDetailedFromPool', () => {
  const data: Record<string, AnilMoveData> = {
    A: { name: 'Ataque', type: 'fire', category: 'Physical', power: 40, accuracy: 100, pp: 15 } as AnilMoveData,
    B: { name: 'Beta', type: 'water', category: 'Special', power: null, accuracy: null, pp: null } as AnilMoveData,
    C: { name: 'Ce', type: 'grass', category: 'Weird', power: 0, accuracy: 0, pp: 5 } as AnilMoveData
  }

  it('should translate unique known moves keeping their order', () => {
    const result = movesDetailedFromPool(['A', 'B', 'A', 'MISSING', 'C'], id => data[id] ?? null)
    expect(result.map(m => [m.name, m.label, m.damage_class, m.pp])).toEqual([
      ['A', 'Ataque', 'physical', 15],
      ['B', 'Beta', 'special', undefined],
      ['C', 'Ce', 'status', 5]
    ])
  })
})

describe('classifyRole and natures', () => {
  const stats = (hp: number, attack: number, defense: number, spa: number, spd: number, speed: number): StatMap =>
    ({ hp, attack, defense, 'special-attack': spa, 'special-defense': spd, speed })

  it('should classify mixed attackers', () => {
    expect(classifyRole(stats(70, 100, 70, 100, 70, 60)).role).toBe('mixed')
  })

  it('should classify bulky special walls and slow special breakers', () => {
    expect(classifyRole(stats(250, 5, 60, 35, 120, 30)).role).toBe('wall-special')
    expect(classifyRole(stats(60, 40, 60, 120, 60, 40)).role).toBe('breaker-special')
  })

  it('should classify slow physical breakers and fast special sweepers', () => {
    expect(classifyRole(stats(60, 120, 60, 40, 60, 40)).role).toBe('breaker-physical')
    expect(classifyRole(stats(60, 40, 60, 120, 60, 130)).role).toBe('sweeper-special')
  })

  it.each<[Role, number, string]>([
    ['sweeper-physical', 100, 'ADAMANT'], ['sweeper-physical', 99, 'JOLLY'],
    ['sweeper-special', 100, 'MODEST'], ['sweeper-special', 99, 'TIMID'],
    ['breaker-physical', 50, 'ADAMANT'], ['breaker-special', 50, 'MODEST'],
    ['mixed', 90, 'NAIVE'], ['mixed', 89, 'RASH'],
    ['wall-physical', 50, 'IMPISH'], ['wall-special', 50, 'CALM']
  ])('should pick the nature of %s at speed %i', (role, speed, expected) => {
    expect(natureKeyForRole(role, speed)).toBe(expected)
  })
})

describe('items and abilities', () => {
  it('should format an item without a known number', () => {
    expect(pickItem('wall-physical', false, 50)).toContain('Restos')
  })

  it('should keep the visible ability when no description favours another', () => {
    const abilities = [{ id: 'A', name: 'A', hidden: false }, { id: 'B', name: 'B', hidden: true }]
    expect(pickAbility(abilities, 'sweeper-physical', () => null)).toEqual({ id: 'A', name: 'A' })
    expect(pickAbility(abilities, 'wall-physical', () => ({ description: 'Nada relevante', flags: [] }))).toEqual({ id: 'A', name: 'A' })
  })

  it('should fall back to the first ability when every ability is hidden', () => {
    expect(pickAbility([{ id: 'H', name: 'H', hidden: true }], 'wall-special', () => null)).toEqual({ id: 'H', name: 'H' })
    expect(pickAbility([], 'wall-special', () => null)).toEqual({ id: '', name: '' })
  })

  it('should display a question mark for a mega stone without a known number', () => {
    const stats: StatMap = { hp: 80, attack: 100, defense: 80, 'special-attack': 60, 'special-defense': 80, speed: 100 }
    expect(computeSet({ stats, isMega: true, megaStone: 'Piedra Inventada' }).item).toContain('n.º ?')
  })
})
