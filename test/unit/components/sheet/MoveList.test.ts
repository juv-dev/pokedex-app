import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import MoveList from '../../../../src/components/sheet/MoveList.vue'
import type { TemplateGameData } from '../../../../src/lib/types'
import { templateCard } from '../../../__mocks__/fixtures'

vi.mock('../../../../src/lib/anilData', async orig => {
  const actual = await orig<typeof import('../../../../src/lib/anilData')>()
  const numbers: Record<string, number> = { GIGADRAIN: 100, TOXIC: 200 }
  return { ...actual, getAnilMoveNumber: (id: string) => numbers[id] ?? null }
})

const gameData = {
  move: (id: string) => ({
    GIGADRAIN: { name: 'Gigadrenado', type: 'grass', category: 'Special', power: 75, accuracy: 100, pp: 10 },
    TOXIC: { name: 'Tóxico', type: 'poison', category: 'Status', power: null, accuracy: 90, pp: 10 }
  }[id])
} as unknown as TemplateGameData

const card = templateCard({ moveIds: ['GIGADRAIN', 'TOXIC'], moves: ['Gigadrenado', 'Tóxico'] })

describe('MoveList', () => {
  it('should show an empty state when there is no set', () => {
    const wrapper = mount(MoveList, { props: { card: null, gameData, nodeTypes: ['grass'] } })
    expect(wrapper.get('.sheet-moves-empty').text()).toContain('Sin datos')
  })

  it('should build each row from the real set data', () => {
    const wrapper = mount(MoveList, { props: { card, gameData, nodeTypes: ['grass', 'poison'] } })
    const rows = wrapper.findAll('.sheet-move')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('Gigadrenado')
    expect(rows[0].text()).toContain('75')
    expect(rows[0].text()).toContain('10')
  })

  it('should flag STAB, utility and coverage from the move category and types', () => {
    const wrapper = mount(MoveList, { props: { card, gameData, nodeTypes: ['grass', 'poison'] } })
    const rows = wrapper.findAll('.sheet-move-meta').map(m => m.text())
    expect(rows[0]).toContain('STAB')
    expect(rows[1]).toContain('Utilidad')
  })

  it('should keep the set order so it matches what gets written to the save', () => {
    const asWritten = templateCard({ moveIds: ['TOXIC', 'GIGADRAIN'], moves: ['Tóxico', 'Gigadrenado'] })
    const wrapper = mount(MoveList, { props: { card: asWritten, gameData, nodeTypes: ['grass', 'poison'] } })
    const names = wrapper.findAll('.sheet-move-name').map(m => m.text())
    expect(names[0]).toContain('#200 · Tóxico')
    expect(names[1]).toContain('#100 · Gigadrenado')
  })
})

describe('MoveList fallbacks', () => {
  it('should label unknown moves with the card text and neutral defaults', () => {
    const unknown = templateCard({ moveIds: ['MYSTERY', 'OTHER'], moves: ['Misterio'] })
    const wrapper = mount(MoveList, { props: { card: unknown, gameData, nodeTypes: ['grass'], title: 'Mi set' } })
    expect(wrapper.get('h2').text()).toBe('Mi set')
    const names = wrapper.findAll('.sheet-move-name').map(n => n.text())
    expect(names).toEqual(['— · Misterio', '— · OTHER'])
    expect(wrapper.findAll('.sheet-move-meta').map(n => n.text())).toEqual(['— · Cobertura', '— · Cobertura'])
    expect(wrapper.findAll('.sheet-move-pot').map(n => n.text())).toEqual(['—', '—'])
    expect(wrapper.find('.sheet-move-acc').exists()).toBe(false)
  })

  it('should mark the moves of the Pokémon type as STAB and show their accuracy', () => {
    const wrapper = mount(MoveList, { props: { card, gameData, nodeTypes: ['grass'] } })
    expect(wrapper.findAll('.sheet-move-meta')[0].text()).toContain('STAB')
    expect(wrapper.findAll('.sheet-move-acc').map(n => n.text())).toEqual(['100', '90'])
  })
})
