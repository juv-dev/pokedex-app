import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PokemonSheet from '../../../../src/components/sheet/PokemonSheet.vue'
import StatBlock from '../../../../src/components/sheet/StatBlock.vue'
import type { DexNode, TemplateGameData, TemplateCardVM } from '../../../../src/lib/types'

const gameData = { move: () => undefined } as unknown as TemplateGameData

function card(evs: number[], ivs: number[]): TemplateCardVM {
  return {
    tier: 'optimo', tierLabel: 'Óptimo', roleId: 'wall-physical', roleLabel: 'Muro físico',
    abilityDisplay: '', itemDisplay: '', natureDisplay: '', natureKey: 'TIMID',
    evs, ivs, moves: [], moveIds: [], justification: '', note: '', bannerText: '', isPrimary: true, alternatives: []
  } as unknown as TemplateCardVM
}

const node = {
  internalName: 'VENUSAUR', dexNum: 3, displayName: 'Venusaur', genus: 'Semilla',
  sprite: '/s.png', types: ['grass', 'poison'], heightM: '2.0', weightKg: '100.0',
  stats: { hp: 80, attack: 82, defense: 83, 'special-attack': 100, 'special-defense': 100, speed: 80 },
  eggGroups: [{ name: 'monster', url: '' }],
  abilities: [{ ability: { name: 'overgrow', url: '' }, is_hidden: false }],
  stageKind: 'base', isMega: false, megaStone: null, evoLabel: ''
} as unknown as DexNode

const baseProps = {
  node, nodes: [node], idx: 0, cards: [], gameData, crumbs: ['Pokédex', '#003', 'Venusaur']
}

describe('PokemonSheet', () => {
  it('should render the breadcrumb and the core panels in dex context', () => {
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, context: 'dex' as const } })
    expect(wrapper.get('.sheet-back').text()).toContain('Venusaur')
    expect(wrapper.find('.sheet-summary').exists()).toBe(true)
    expect(wrapper.find('.sheet-info').exists()).toBe(true)
    expect(wrapper.find('.sheet-stats').exists()).toBe(true)
    expect(wrapper.find('.sheet-mega').exists()).toBe(false)
  })

  it('should keep the general-info panel in save context', () => {
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, context: 'save' as const, crumbs: ['Mi partida', 'Caja 1', 'Venusaur'] } })
    expect(wrapper.find('.sheet-info').exists()).toBe(true)
    expect(wrapper.find('.sheet-summary').exists()).toBe(true)
  })

  it('should show a labelled back control in save context', () => {
    const dex = mount(PokemonSheet, { props: { ...baseProps, context: 'dex' as const } })
    expect(dex.find('.sheet-back-label').exists()).toBe(false)
    const save = mount(PokemonSheet, { props: { ...baseProps, context: 'save' as const } })
    expect(save.get('.sheet-back-label').text()).toContain('Vista del equipo')
  })

  it('should emit back when the breadcrumb button is pressed', async () => {
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, context: 'save' as const } })
    await wrapper.get('.sheet-back').trigger('click')
    expect(wrapper.emitted('back')).toBeTruthy()
  })

  it('should offer species navigation in both contexts when neighbours exist', () => {
    const dex = mount(PokemonSheet, { props: { ...baseProps, context: 'dex' as const, prevAvailable: true, nextAvailable: true } })
    expect(dex.findAll('.sheet-nav-btn')).toHaveLength(2)
    const save = mount(PokemonSheet, { props: { ...baseProps, context: 'save' as const, prevAvailable: true } })
    expect(save.find('.sheet-nav').exists()).toBe(true)
  })

  it('should hide species navigation when no neighbour is available', () => {
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, context: 'save' as const } })
    expect(wrapper.find('.sheet-nav').exists()).toBe(false)
  })

  it('should render the evolution line only when the family has more than one form', () => {
    const alone = mount(PokemonSheet, { props: { ...baseProps, context: 'dex' as const } })
    expect(alone.find('.sheet-evo').exists()).toBe(false)

    const ivysaur = { ...node, internalName: 'IVYSAUR', displayName: 'Ivysaur', stageKind: 'evo', parentInternalName: 'VENUSAUR', evoLabel: 'Nivel 16' } as unknown as DexNode
    const family = mount(PokemonSheet, { props: { ...baseProps, nodes: [node, ivysaur], context: 'dex' as const } })
    expect(family.find('.sheet-evo').exists()).toBe(true)
    expect(family.findAll('.sheet-evo-row')).toHaveLength(2)
  })

  it('should feed the recommended set EVs and IVs to the stat block, ignoring the save file values', () => {
    const recommended = card([4, 0, 0, 252, 0, 252], [31, 0, 31, 31, 31, 31])
    const wrapper = mount(PokemonSheet, {
      props: {
        ...baseProps, context: 'save' as const, cards: [recommended],
        saveEvs: [0, 0, 0, 0, 0, 0], saveIvs: [0, 0, 0, 0, 0, 0]
      }
    })
    const stats = wrapper.findComponent(StatBlock)
    expect(stats.props('evs')).toEqual([4, 0, 0, 252, 0, 252])
    expect(stats.props('ivs')).toEqual([31, 0, 31, 31, 31, 31])
  })
})

describe('PokemonSheet derived data', () => {
  const stage = (over: Record<string, unknown>) => ({ ...node, ...over }) as unknown as DexNode
  const mega = stage({ internalName: 'VENUSAUR', displayName: 'Mega Venusaur', stageKind: 'mega', isMega: true, megaStone: 'Venusaurita', evoLabel: 'Requiere Venusaurita' })

  it('should emit prev and next from the navigation buttons', async () => {
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, context: 'dex' as const, prevAvailable: true, nextAvailable: true } })
    const [prev, next] = wrapper.findAll('.sheet-nav-btn')
    await prev.trigger('click')
    await next.trigger('click')
    expect(wrapper.emitted('prev')).toHaveLength(1)
    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it('should disable the unavailable navigation direction', () => {
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, context: 'dex' as const, nextAvailable: true } })
    const [prev, next] = wrapper.findAll('.sheet-nav-btn')
    expect(prev.attributes('disabled')).toBeDefined()
    expect(next.attributes('disabled')).toBeUndefined()
  })

  it('should pass the saved EVs and IVs to the stat block when there is no template card', () => {
    const wrapper = mount(PokemonSheet, {
      props: { ...baseProps, context: 'save' as const, saveEvs: [1, 2, 3, 4, 5, 6], saveIvs: [7, 8, 9, 10, 11, 12] }
    })
    const block = wrapper.getComponent(StatBlock)
    expect(block.props('evs')).toEqual([1, 2, 3, 4, 5, 6])
    expect(block.props('ivs')).toEqual([7, 8, 9, 10, 11, 12])
  })

  it('should default to zero EVs and perfect IVs without any source', () => {
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, context: 'dex' as const } })
    const block = wrapper.getComponent(StatBlock)
    expect(block.props('evs')).toEqual([0, 0, 0, 0, 0, 0])
    expect(block.props('ivs')).toEqual([31, 31, 31, 31, 31, 31])
  })

  it('should mark the stats raised and lowered by the nature of the card', () => {
    const timid = { ...card([0, 0, 0, 0, 0, 0], [31, 31, 31, 31, 31, 31]), natureKey: 'timid' }
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, cards: [timid], context: 'dex' as const } })
    const block = wrapper.getComponent(StatBlock)
    expect(block.props('raisesIdx')).toBe(5)
    expect(block.props('lowersIdx')).toBe(1)
  })

  it('should not mark any stat for neutral or unknown natures', () => {
    const hardy = { ...card([0, 0, 0, 0, 0, 0], [31, 31, 31, 31, 31, 31]), natureKey: 'HARDY' }
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, cards: [hardy], context: 'dex' as const } })
    const block = wrapper.getComponent(StatBlock)
    expect(block.props('raisesIdx')).toBeNull()
    expect(block.props('lowersIdx')).toBeNull()
    const unknown = { ...hardy, natureKey: '' }
    const other = mount(PokemonSheet, { props: { ...baseProps, cards: [unknown], context: 'dex' as const } })
    expect(other.getComponent(StatBlock).props('raisesIdx')).toBeNull()
  })

  it('should describe how an evolved form is obtained, naming the previous species', () => {
    const ivysaur = stage({ internalName: 'IVYSAUR', displayName: 'Ivysaur', stageKind: 'evo', parentInternalName: 'BULBASAUR', evoLabel: 'Evoluciona subiendo de nivel — nivel 16' })
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, node: ivysaur, nodes: [node, ivysaur], idx: 1, context: 'dex' as const } })
    expect(wrapper.text()).toContain('Desde Bulbasaur · subiendo de nivel — nivel 16')
  })

  it('should describe an evolved form without a known previous species by its method only', () => {
    const ivysaur = stage({ internalName: 'IVYSAUR', displayName: 'Ivysaur', stageKind: 'evo', parentInternalName: null, evoLabel: 'Evoluciona con piedra' })
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, node: ivysaur, nodes: [node, ivysaur], idx: 1, context: 'dex' as const } })
    expect(wrapper.text()).toContain('con piedra')
    expect(wrapper.text()).not.toContain('Desde')
  })

  it('should render the mega row and split the forms area when there are both evolutions and megas', () => {
    const ivysaur = stage({ internalName: 'IVYSAUR', displayName: 'Ivysaur', stageKind: 'evo', parentInternalName: 'VENUSAUR', evoLabel: 'Nivel 16' })
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, nodes: [node, ivysaur, mega], context: 'dex' as const } })
    expect(wrapper.get('.sheet-forms').classes()).toContain('is-split')
    expect(wrapper.get('.sheet-row-lower').classes()).toContain('has-mega')
    expect(wrapper.find('.sheet-mega').exists()).toBe(true)
  })

  it('should emit form-select with the index of the clicked evolution or mega', async () => {
    const ivysaur = stage({ internalName: 'IVYSAUR', displayName: 'Ivysaur', stageKind: 'evo', parentInternalName: 'VENUSAUR', evoLabel: 'Nivel 16' })
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, nodes: [node, ivysaur, mega], context: 'dex' as const } })
    await wrapper.findAll('.sheet-evo-row')[1].trigger('click')
    await wrapper.get('.sheet-mega-card').trigger('click')
    expect(wrapper.emitted('form-select')).toEqual([[1], [2]])
  })

  it('should show only the megas row when the family has no evolutions', () => {
    const wrapper = mount(PokemonSheet, { props: { ...baseProps, nodes: [node, mega], context: 'dex' as const } })
    expect(wrapper.get('.sheet-forms').classes()).not.toContain('is-split')
    expect(wrapper.find('.sheet-evo').exists()).toBe(false)
  })

  it('should show quality, legend and comparison only in save context', () => {
    const comparison = {
      role: 'wall-physical', matchReason: 'role', matchedCount: 1,
      rows: [
        { field: 'nature', status: 'match', templateValue: 'a', savedValue: 'a' },
        { field: 'item', status: 'differs', templateValue: 'a', savedValue: 'b' },
        { field: 'ability', status: 'acceptable-variant', templateValue: 'a', savedValue: 'b' }
      ]
    }
    const save = mount(PokemonSheet, {
      props: { ...baseProps, context: 'save' as const, saveQuality: { score: 91, tier: 'optimo' as const }, saveComparison: comparison as never }
    })
    expect(save.find('.setq').exists()).toBe(true)
    expect(save.find('.sheet-legend').exists()).toBe(true)
    expect(save.find('.setcmp').exists()).toBe(true)
    expect(save.get('.sheet-moves h2').text()).toBe('Movimientos del set')
    const dex = mount(PokemonSheet, {
      props: { ...baseProps, context: 'dex' as const, saveQuality: { score: 91, tier: 'optimo' as const }, saveComparison: comparison as never }
    })
    expect(dex.find('.setq').exists()).toBe(false)
    expect(dex.find('.sheet-legend').exists()).toBe(false)
    expect(dex.find('.setcmp').exists()).toBe(false)
    expect(dex.get('.sheet-moves h2').text()).toBe('Movimientos')
  })
})
