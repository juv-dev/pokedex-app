import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import InstanceConfigPanel from '../../../../src/components/configure/InstanceConfigPanel.vue'
import type { InstanceRow } from '../../../../src/lib/configureRows'
import type { PokemonDraft } from '../../../../src/lib/draftStore'
import type { MegaOption } from '../../../../src/lib/recommendedSet'
import type { MegaRecommendation } from '../../../../src/lib/megaRecommendation'

const row: InstanceRow = {
  instanceKey: 'pid:1',
  internalName: 'CHARIZARD',
  displayName: 'Charizard',
  speciesName: 'Charizard',
  num: 6,
  level: 100,
  sprite: '/s.png',
  types: ['fire', 'flying'],
  location: { source: 'team', box: null, slot: null },
  locationLabel: 'Equipo',
  slotLabel: '—'
}

const draft: PokemonDraft = {
  saveId: 's', instanceKey: 'pid:1',
  location: { source: 'team', box: null, slot: null },
  speciesId: 'CHARIZARD', selectedFormId: '', favorite: false,
  recommendedSet: {
    source: 'template', tier: 'optimo', referenceFrom: null, megaFormName: null,
    base: [78, 84, 78, 109, 85, 100],
    evs: [0, 0, 0, 252, 4, 252], ivs: [31, 31, 31, 31, 31, 31],
    moves: [{ id: 'FIREBLAST', pp: 5 }, { id: 'AIRSLASH', pp: 15 }],
    nature: 'TIMID', item: 'HEAVYDUTYBOOTS', ability: 'BLAZE'
  },
  reviewState: 'pending', updatedAt: 1
}

const megaForms: MegaOption[] = [
  { formName: 'Mega Charizard X', megaStone: 'CHARIZARDITEX', megaStoneName: 'Charizardita X', megaMove: null },
  { formName: 'Mega Charizard Y', megaStone: 'CHARIZARDITEY', megaStoneName: 'Charizardita Y', megaMove: null }
]

const recommendation: MegaRecommendation = {
  formName: 'Mega Charizard X',
  label: 'Mega Charizard X',
  reasons: ['Sube +100 de estadísticas base.', 'Resiste rock, un punto flojo compartido del equipo.']
}

function mountPanel(over: Record<string, unknown> = {}) {
  return mount(InstanceConfigPanel, {
    props: {
      row, draft, saveState: 'saved', megaForms, recommendation, favorite: false, ...over
    }
  })
}

async function mountEditing(over: Record<string, unknown> = {}) {
  const wrapper = mountPanel(over)
  await wrapper.get('.cfg-panel-edit').trigger('click')
  return wrapper
}

describe('InstanceConfigPanel', () => {
  it('should prompt to pick a Pokémon when there is no row', () => {
    const wrapper = mountPanel({ row: null })
    expect(wrapper.text()).toContain('Elegí un Pokémon')
  })

  it('should summarise a saved draft with edit and discard actions', async () => {
    const wrapper = mountPanel()
    expect(wrapper.get('.cfg-panel-done').text()).toMatch(/ya tiene su mejor configuración/i)
    expect(wrapper.find('.cfg-form-opts').exists()).toBe(false)
    await wrapper.get('.cfg-panel-discard').trigger('click')
    expect(wrapper.emitted('discard')).toBeTruthy()
  })

  it('should list the current form plus each mega once editing, current form checked', async () => {
    const wrapper = await mountEditing()
    const opts = wrapper.findAll('.cfg-form-opt')
    expect(opts).toHaveLength(3)
    expect(opts[0].text()).toContain('Forma actual')
    expect((opts[0].find('input').element as HTMLInputElement).checked).toBe(true)
  })

  it('should mark the recommended form and explain it as contextual', async () => {
    const wrapper = await mountEditing()
    const recOpt = wrapper.findAll('.cfg-form-opt').find(o => o.text().includes('Mega Charizard X'))!
    expect(recOpt.find('.cfg-form-rec').exists()).toBe(true)
    expect(wrapper.get('.cfg-form-why').text()).toMatch(/contextual/i)
    expect(wrapper.get('.cfg-form-why').text()).toMatch(/se aplica sola/i)
  })

  it('should not render a form selector when the species has no mega', async () => {
    const wrapper = await mountEditing({ megaForms: [], recommendation: { formName: '', label: 'Forma actual', reasons: [] } })
    expect(wrapper.find('.cfg-form-opts').exists()).toBe(false)
    expect(wrapper.text()).toContain('Sin formas alternativas')
  })

  it('should emit select-form when a form is chosen', async () => {
    const wrapper = await mountEditing()
    await wrapper.findAll('.cfg-form-opt input')[1].setValue(true)
    expect(wrapper.emitted('select-form')?.[0]).toEqual(['Mega Charizard X'])
  })

  it('should reflect the local draft state and the specimen facts', () => {
    const wrapper = mountPanel()
    expect(wrapper.get('.cfg-panel-save').text()).toContain('Guardado localmente')
    const facts = wrapper.get('.cfg-panel-facts').text()
    expect(facts).toContain('Nivel')
    expect(facts).toContain('Formas')
  })

  it('should show a preview and an apply action when there is no draft yet', async () => {
    const wrapper = mountPanel({ draft: undefined })
    expect(wrapper.get('.cfg-panel-preview').text()).toMatch(/vista previa/i)
    await wrapper.get('.cfg-panel-apply').trigger('click')
    expect(wrapper.emitted('apply')).toBeTruthy()
  })

  it('should open the full sheet from the specimen row', async () => {
    const wrapper = mountPanel()
    await wrapper.get('.cfg-detail-link').trigger('click')
    expect(wrapper.emitted('open-detail')).toBeTruthy()
  })

  it('should flag an already-configured instance and offer to configure it anyway', async () => {
    const wrapper = mountPanel({ draft: undefined, ready: true })
    expect(wrapper.get('.cfg-panel-optimal').text()).toMatch(/ya trae su mejor configuración/i)
    expect(wrapper.find('.cfg-form-opts').exists()).toBe(false)
    await wrapper.get('.cfg-panel-apply').trigger('click')
    expect(wrapper.emitted('apply')).toBeTruthy()
  })
})

describe('InstanceConfigPanel artwork, facts and states', () => {
  it('should prefer the mega sprite, then a local sprite, then the official artwork, then the row sprite', () => {
    const mega = mountPanel({ megaSprite: '/mega.png' })
    expect(mega.get('.cfg-feature-sprite img').attributes('src')).toBe('/mega.png')
    const local = mountPanel({ row: { ...row, internalName: 'ROYALEON', num: null } })
    expect(local.get('.cfg-feature-sprite img').attributes('src')).toBe('/anil-sprites/royaleon.png')
    const official = mountPanel()
    expect(official.get('.cfg-feature-sprite img').attributes('src')).toContain('/official-artwork/6.png')
    const custom = mountPanel({ row: { ...row, internalName: 'CUSTOMMON', num: 1500 } })
    expect(custom.get('.cfg-feature-sprite img').attributes('src')).toBe('/s.png')
    const noNumber = mountPanel({ row: { ...row, internalName: 'CUSTOMMON', num: null } })
    expect(noNumber.get('.cfg-feature-sprite img').attributes('src')).toBe('/s.png')
  })

  it('should fall back to the row sprite when the artwork fails to load', async () => {
    const wrapper = mountPanel()
    const img = wrapper.get('.cfg-feature-sprite img')
    await img.trigger('error')
    expect((img.element as HTMLImageElement).src).toContain('/s.png')
    await img.trigger('error')
    expect((img.element as HTMLImageElement).src).toContain('/s.png')
  })

  it('should show number, region, level, location, slot and forms count', () => {
    const wrapper = mountPanel({ row: { ...row, num: 6, slotLabel: '3', locationLabel: 'Caja 2' } })
    expect(wrapper.get('.cfg-feature-num').text()).toBe('#006')
    expect(wrapper.get('.cfg-feature-loc').text()).toBe('Caja 2 · Slot 3')
    expect(wrapper.get('.cfg-panel-facts').text()).toContain('Kanto')
    expect(wrapper.get('.cfg-panel-facts').text()).toContain('3')
    expect(wrapper.get('.cfg-feature-type').text()).toBe('Fuego / Volador')
  })

  it('should label exclusive species as Añil without a number and region', () => {
    const wrapper = mountPanel({ row: { ...row, internalName: 'CUSTOMMON', num: null, types: [] } })
    expect(wrapper.get('.cfg-feature-num').text()).toBe('Añil')
    expect(wrapper.get('.cfg-panel-facts').text()).toContain('Añil')
    expect(wrapper.find('.cfg-feature-type').exists()).toBe(false)
    const unknownGen = mountPanel({ row: { ...row, num: 2000 } })
    expect(unknownGen.get('.cfg-panel-facts').text()).toContain('Añil')
  })

  it.each([
    ['saving', 'Guardando…'], ['saved', 'Guardado localmente'], ['error', 'Error al guardar'], ['none', 'Forma actual · guardado automático']
  ])('should describe the save state %s', (state, text) => {
    expect(mountPanel({ saveState: state }).get('.cfg-panel-save').text()).toBe(text)
  })

  it('should preview the recommended set when there is no draft and apply it', async () => {
    const wrapper = mountPanel({ draft: undefined })
    expect(wrapper.get('.cfg-panel-preview').text()).toContain('todavía no aplicado')
    await wrapper.get('.cfg-panel-apply').trigger('click')
    expect(wrapper.emitted('apply')).toHaveLength(1)
    expect(wrapper.find('.cfg-panel-discard').exists()).toBe(false)
  })

  it('should say the instance is already optimal and allow configuring it anyway', async () => {
    const wrapper = mountPanel({ draft: undefined, ready: true })
    expect(wrapper.get('.cfg-panel-optimal').text()).toContain('ya trae su mejor configuración')
    await wrapper.get('.cfg-panel-apply').trigger('click')
    expect(wrapper.emitted('apply')).toHaveLength(1)
    const mega = mountPanel({ draft: undefined, ready: true, megaForm: 'Mega Charizard X' })
    expect(mega.get('.cfg-panel-optimal').text()).toContain('ya lleva Mega Charizard X')
    expect(mega.get('.cfg-feature-name').text()).toBe('Mega Charizard X')
  })

  it('should show the chosen form name from the draft', () => {
    const wrapper = mountPanel({ draft: { ...draft, selectedFormId: 'Mega Charizard Y' } })
    expect(wrapper.get('.cfg-feature-name').text()).toBe('Mega Charizard Y')
  })

  it('should explain the recommendation, mark it and leave the editor with Listo', async () => {
    const wrapper = await mountEditing()
    expect(wrapper.get('.cfg-form-rec').text()).toBe('Recomendada')
    expect(wrapper.get('.cfg-form-why').text()).toContain('¿Por qué Mega Charizard X?')
    await wrapper.get('.cfg-panel-edit').trigger('click')
    expect(wrapper.find('.cfg-form-opts').exists()).toBe(false)
    expect(wrapper.find('.cfg-panel-done').exists()).toBe(true)
  })

  it('should list megas that need a move and omit the reasons when there are none', async () => {
    const wrapper = await mountEditing({
      megaForms: [{ formName: 'Mega Rayquaza', megaStone: null, megaStoneName: null, megaMove: 'Ascenso Draco' }],
      recommendation: { formName: 'Mega Rayquaza', label: 'Mega Rayquaza', reasons: [] }
    })
    expect(wrapper.get('.cfg-form-desc').text()).toBe('Sin megapiedra')
    expect(wrapper.text()).toContain('Ascenso Draco')
    expect(wrapper.find('.cfg-form-why').exists()).toBe(false)
  })

  it('should note when the species has no alternative forms', async () => {
    const wrapper = await mountEditing({ megaForms: [], recommendation: null })
    expect(wrapper.get('.cfg-panel-note').text()).toContain('Sin formas alternativas')
  })

  it('should emit the chosen form, the favorite toggle and the detail request', async () => {
    const wrapper = await mountEditing({ favorite: true })
    expect(wrapper.get('.cfg-panel-favnote').text()).toContain('Favoritos')
    await wrapper.findAll('.cfg-form-opt input')[1].setValue(true)
    expect(wrapper.emitted('select-form')).toEqual([['Mega Charizard X']])
    await wrapper.get('.cfg-panel-fav').trigger('click')
    expect(wrapper.emitted('toggle-favorite')).toEqual([['CHARIZARD']])
    expect(wrapper.get('.cfg-panel-fav').attributes('aria-label')).toBe('Quitar de favoritos')
    await wrapper.get('.cfg-detail-link').trigger('click')
    expect(wrapper.emitted('open-detail')).toHaveLength(1)
  })

  it('should leave edit mode when another instance is selected', async () => {
    const wrapper = await mountEditing()
    expect(wrapper.find('.cfg-form-opts').exists()).toBe(true)
    await wrapper.setProps({ row: { ...row, instanceKey: 'pid:2' } })
    expect(wrapper.find('.cfg-form-opts').exists()).toBe(false)
  })
})
