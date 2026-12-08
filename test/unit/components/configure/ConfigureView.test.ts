import { describe, expect, it, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ConfigureView from '../../../../src/components/configure/ConfigureView.vue'
import { usePokemonDrafts } from '../../../../src/composables/usePokemonDrafts'
import { MemoryBackend } from '../../../../src/lib/draftStore'
import { instanceKeyOf } from '../../../../src/lib/instanceKey'
import { saveFavorites } from '../../../../src/lib/favorites'
import { useFavorites } from '../../../../src/composables/useFavorites'
import { recommendedSetFor } from '../../../../src/lib/recommendedSet'
import { STAT_KEYS, type TeamSummary } from '../../../../src/lib/team'

let pid = 1
function mon(over: Partial<TeamSummary> & { internalName: string }): TeamSummary {
  return {
    raw: { __class: 'Pokemon', __ivars: { '@personalID': pid++ } },
    dexNum: 6, displayName: over.internalName, nickname: null, sprite: '/s.png', types: ['fire'],
    level: 100, isShiny: false, speciesSlug: over.internalName.toLowerCase(), isCustom: false,
    ballId: null, ballLabel: '', inParty: false, boxIndex: 0, boxName: 'Caja 1', boxSlot: 0, ...over
  }
}

function mountView(summaries: TeamSummary[]) {
  const drafts = usePokemonDrafts(new MemoryBackend())
  const wrapper = mount(ConfigureView, {
    props: { summaries, saveId: 'save:test', drafts, fileName: 'Partida 1.rxdata' }
  })
  const idle = () => (wrapper.vm as unknown as { whenIdle: () => Promise<void> }).whenIdle()
  return { wrapper, drafts, idle }
}

async function selectFirst(wrapper: ReturnType<typeof mountView>['wrapper'], idle: () => Promise<void>) {
  await wrapper.get('.cfg-card').trigger('click')
  await idle()
  await flushPromises()
}

beforeEach(() => {
  pid = 1
  saveFavorites([])
  const shared = useFavorites()
  for (const name of [...shared.favorites.value]) shared.toggleFavorite(name)
})

describe('ConfigureView', () => {
  it('should render one card per instance', () => {
    const { wrapper } = mountView([
      mon({ internalName: 'CHARIZARD', inParty: true }),
      mon({ internalName: 'PIKACHU', boxSlot: 1 })
    ])
    expect(wrapper.findAll('.cfg-card')).toHaveLength(2)
  })

  it('should not create a draft on select but persist one when the set is applied', async () => {
    const summary = mon({ internalName: 'CHARIZARD', inParty: true })
    const { wrapper, drafts, idle } = mountView([summary])
    const key = instanceKeyOf(summary)

    await selectFirst(wrapper, idle)
    expect(drafts.getDraft(key)).toBeUndefined()

    await wrapper.get('.cfg-panel-apply').trigger('click')
    await idle()
    await flushPromises()

    const draft = drafts.getDraft(key)
    expect(draft).toBeDefined()
    expect(draft?.speciesId).toBe('CHARIZARD')
    expect(draft?.recommendedSet.moves.length).toBeGreaterThan(0)
    expect(drafts.stateOf(key)).toBe('saved')
    expect(wrapper.text()).toContain('Guardado localmente')
  })

  it('should apply the recommended set to every pending instance in bulk', async () => {
    const mons = [
      mon({ internalName: 'CHARIZARD', inParty: true }),
      mon({ internalName: 'PIKACHU', boxSlot: 1 }),
      mon({ internalName: 'BLASTOISE', boxSlot: 2 })
    ]
    const { wrapper, drafts, idle } = mountView(mons)
    await wrapper.get('.cfg-apply-all').trigger('click')
    await idle()
    await flushPromises()
    for (const m of mons) expect(drafts.getDraft(instanceKeyOf(m))).toBeDefined()
    expect(wrapper.text()).toContain('3 cambios guardados')
    expect(wrapper.get('.cfg-review').text()).toContain('Revisar 3 cambios')
  })

  it('should recompute the set when a mega form is chosen', async () => {
    const summary = mon({ internalName: 'CHARIZARD', inParty: true, dexNum: 6 })
    const { wrapper, drafts, idle } = mountView([summary])
    await selectFirst(wrapper, idle)

    const radios = wrapper.findAll('.cfg-form-opt input')
    expect(radios.length).toBeGreaterThan(1)
    await radios[1].setValue(true)
    await idle()
    await flushPromises()

    const draft = drafts.getDraft(instanceKeyOf(summary))!
    expect(draft.selectedFormId).not.toBe('')
    expect(draft.recommendedSet.megaFormName).toBe(draft.selectedFormId)
  })

  it('should filter by team scope and by search', async () => {
    const { wrapper } = mountView([
      mon({ internalName: 'CHARIZARD', inParty: true }),
      mon({ internalName: 'PIKACHU', boxSlot: 1 }),
      mon({ internalName: 'BLASTOISE', boxSlot: 2 })
    ])
    await wrapper.findAll('.cfg-scope-tab')[1].trigger('click')
    expect(wrapper.findAll('.cfg-card')).toHaveLength(1)

    await wrapper.findAll('.cfg-scope-tab')[0].trigger('click')
    await wrapper.get('.cfg-search input').setValue('pika')
    expect(wrapper.findAll('.cfg-card')).toHaveLength(1)
    expect(wrapper.get('.cfg-card').text()).toContain('Pikachu')
  })

  it('should cap the gallery at six cards per page', () => {
    const many = Array.from({ length: 20 }, (_, i) => mon({ internalName: 'CHARIZARD', boxSlot: i }))
    const { wrapper } = mountView(many)
    expect(wrapper.findAll('.cfg-card')).toHaveLength(6)
    expect(wrapper.find('.cfg-pager').exists()).toBe(true)
  })

  it('should emit open-detail for the active instance', async () => {
    const summary = mon({ internalName: 'CHARIZARD', inParty: true })
    const { wrapper, idle } = mountView([summary])
    await selectFirst(wrapper, idle)
    await wrapper.get('.cfg-detail-link').trigger('click')
    expect(wrapper.emitted('open-detail')?.[0]).toEqual([instanceKeyOf(summary), [summary.internalName]])
  })

  it('should emit the currently filtered order, not the raw roster order, alongside open-detail', async () => {
    const summaries = [
      mon({ internalName: 'CHARIZARD', inParty: true }),
      mon({ internalName: 'PIKACHU', boxSlot: 1 }),
      mon({ internalName: 'BLASTOISE', boxSlot: 2 })
    ]
    const { wrapper, idle } = mountView(summaries)
    await wrapper.get('.cfg-search input').setValue('pika')
    await idle()
    await wrapper.get('.cfg-card').trigger('click')
    await idle()
    await wrapper.get('.cfg-detail-link').trigger('click')
    expect(wrapper.emitted('open-detail')?.[0]).toEqual([instanceKeyOf(summaries[1]), ['PIKACHU']])
  })

  it('should toggle a favorite from the card heart', async () => {
    const { wrapper } = mountView([mon({ internalName: 'CHARIZARD', inParty: true })])
    await wrapper.get('.cfg-card-fav').trigger('click')
    expect(wrapper.get('.cfg-card-fav').classes()).toContain('is-on')
  })

  it('should emit change-file from the load-another-save action', async () => {
    const { wrapper } = mountView([mon({ internalName: 'CHARIZARD', inParty: true })])
    await wrapper.get('.cfg-change-file').trigger('click')
    expect(wrapper.emitted('change-file')).toBeTruthy()
  })

  it('should surface an all-done state when every instance already carries its best set', async () => {
    const set = await recommendedSetFor('DUSTOX')
    expect(set).toBeTruthy()
    const summary: TeamSummary = {
      ...mon({ internalName: 'DUSTOX', inParty: true, types: ['bug', 'poison'] }),
      raw: {
        __class: 'Pokemon',
        __ivars: {
          '@personalID': 1,
          '@level': 100,
          '@nature': set!.nature ?? 'HARDY',
          '@ability': set!.ability ?? '',
          '@item': set!.item ?? '',
          '@ev': Object.fromEntries(STAT_KEYS.map((k, i) => [k, set!.evs[i] ?? 0])),
          '@iv': Object.fromEntries(STAT_KEYS.map((k, i) => [k, set!.ivs[i] ?? 31])),
          '@moves': set!.moves.map(m => ({ __ivars: { '@id': m.id, '@pp': m.pp, '@ppup': 0 } }))
        }
      }
    }
    const { wrapper, idle } = mountView([summary])
    await idle()
    await flushPromises()

    expect(wrapper.get('.cfg-alldone').text()).toMatch(/ya está optimizada/i)
    expect(wrapper.find('.cfg-card').exists()).toBe(true)
    await wrapper.get('.cfg-alldone-btn').trigger('click')
    expect(wrapper.emitted('change-file')).toBeTruthy()
  })

  it('should recognise a re-imported mega by its held stone and label the card with that form', async () => {
    const set = await recommendedSetFor('CHARIZARD', { megaFormName: 'Mega Charizard X' })
    expect(set).toBeTruthy()
    const summary: TeamSummary = {
      ...mon({ internalName: 'CHARIZARD', inParty: true, dexNum: 6, types: ['fire', 'flying'] }),
      raw: {
        __class: 'Pokemon',
        __ivars: {
          '@personalID': 1,
          '@level': 100,
          '@nature': set!.nature ?? 'HARDY',
          '@ability': set!.ability ?? '',
          '@item': set!.item ?? 'CHARIZARDITEX',
          '@ev': Object.fromEntries(STAT_KEYS.map((k, i) => [k, set!.evs[i] ?? 0])),
          '@iv': Object.fromEntries(STAT_KEYS.map((k, i) => [k, set!.ivs[i] ?? 31])),
          '@moves': set!.moves.map(m => ({ __ivars: { '@id': m.id, '@pp': m.pp, '@ppup': 0 } }))
        }
      }
    }
    const { wrapper, drafts, idle } = mountView([summary])
    await idle()
    await flushPromises()

    expect(drafts.getDraft(instanceKeyOf(summary))).toBeUndefined()
    expect(wrapper.get('.cfg-card-name').text()).toBe('Mega Charizard X')
    expect(wrapper.get('.cfg-card').text()).toMatch(/mejor configuración/i)
  })

  it('should flag only the Galarian Corsola as still able to evolve', async () => {
    const { wrapper } = mountView([
      mon({ internalName: 'CORSOLA', form: 1, boxSlot: 0 }),
      mon({ internalName: 'CORSOLA', form: 0, boxSlot: 1 })
    ])
    const evoTab = wrapper.findAll('.cfg-scope-tab').find(t => /sin evolucionar/i.test(t.text()))
    expect(evoTab).toBeTruthy()
    expect(evoTab!.text()).toBe('Sin evolucionar1')

    expect(wrapper.findAll('.cfg-card')).toHaveLength(2)
    await evoTab!.trigger('click')
    expect(wrapper.findAll('.cfg-card')).toHaveLength(1)
  })
})

describe('ConfigureView drafts and filters', () => {
  async function applyActive(wrapper: ReturnType<typeof mountView>['wrapper'], idle: () => Promise<void>) {
    await selectFirst(wrapper, idle)
    await wrapper.get('.cfg-panel-apply').trigger('click')
    await idle()
    await flushPromises()
  }

  it('should discard the draft of the active instance', async () => {
    const summary = mon({ internalName: 'CHARIZARD', inParty: true })
    const { wrapper, drafts, idle } = mountView([summary])
    await applyActive(wrapper, idle)
    expect(drafts.getDraft(instanceKeyOf(summary))).toBeDefined()
    await wrapper.get('.cfg-panel-discard').trigger('click')
    await idle()
    await flushPromises()
    expect(drafts.getDraft(instanceKeyOf(summary))).toBeUndefined()
    expect(wrapper.find('.cfg-review').exists()).toBe(false)
  })

  it('should ask for confirmation before clearing every draft and cancel on blur', async () => {
    const summary = mon({ internalName: 'CHARIZARD', inParty: true })
    const { wrapper, drafts, idle } = mountView([summary])
    await applyActive(wrapper, idle)
    const clear = wrapper.get('.cfg-clear-all')
    await clear.trigger('click')
    expect(clear.text()).toContain('Confirmar: borrar los 1 borradores')
    expect(drafts.getDraft(instanceKeyOf(summary))).toBeDefined()
    await clear.trigger('blur')
    expect(wrapper.get('.cfg-clear-all').text()).toContain('Descartar todos los borradores')
    await clear.trigger('click')
    await clear.trigger('click')
    await idle()
    await flushPromises()
    expect(drafts.getDraft(instanceKeyOf(summary))).toBeUndefined()
  })

  it('should keep the favorite flag of the draft in sync with the heart of the active instance', async () => {
    const summary = mon({ internalName: 'CHARIZARD', inParty: true })
    const { wrapper, drafts, idle } = mountView([summary])
    await applyActive(wrapper, idle)
    expect(drafts.getDraft(instanceKeyOf(summary))?.favorite).toBe(false)
    await wrapper.get('.cfg-card-fav').trigger('click')
    await idle()
    await flushPromises()
    expect(drafts.getDraft(instanceKeyOf(summary))?.favorite).toBe(true)
    expect(wrapper.get('.cfg-fav-toggle').text()).toContain('1')
  })

  it('should show only favorites when the favorites filter is on', async () => {
    const { wrapper } = mountView([
      mon({ internalName: 'CHARIZARD', inParty: true }),
      mon({ internalName: 'PIKACHU', boxSlot: 1 })
    ])
    await wrapper.findAll('.cfg-card-fav')[0].trigger('click')
    await wrapper.get('.cfg-fav-toggle').trigger('click')
    expect(wrapper.findAll('.cfg-card')).toHaveLength(1)
    expect(wrapper.get('.cfg-fav-toggle').attributes('aria-pressed')).toBe('true')
    await wrapper.get('.cfg-fav-toggle').trigger('click')
    expect(wrapper.findAll('.cfg-card')).toHaveLength(2)
  })

  it('should filter the pending instances and hide those that already have a draft', async () => {
    const mons = [
      mon({ internalName: 'CHARIZARD', inParty: true }),
      mon({ internalName: 'PIKACHU', boxSlot: 1 })
    ]
    const { wrapper, idle } = mountView(mons)
    await applyActive(wrapper, idle)
    const pendingTab = wrapper.findAll('.cfg-scope-tab').find(t => /pendientes/i.test(t.text()))!
    await pendingTab.trigger('click')
    expect(wrapper.findAll('.cfg-card')).toHaveLength(1)
    expect(wrapper.get('.cfg-card').text()).toContain('Pikachu')
  })

  it('should keep counting an instance as pending when its evaluation is not possible', async () => {
    const { wrapper, idle } = mountView([mon({ internalName: 'NOTASPECIES', inParty: true })])
    await idle()
    await flushPromises()
    expect(wrapper.text()).toContain('1 pendientes')
    expect(wrapper.get('.cfg-apply-all').text()).toContain('1 pendiente')
  })

  it('should go back to the first page when the filters change and clamp the page to the available ones', async () => {
    const many = Array.from({ length: 20 }, (_, i) => mon({ internalName: 'CHARIZARD', boxSlot: i }))
    const { wrapper } = mountView(many)
    await wrapper.findAll('.cfg-pager-num')[2].trigger('click')
    expect(wrapper.get('.cfg-pager-range').text()).toBe('13–18 de 20')
    await wrapper.get('.cfg-search input').setValue('zzz')
    expect(wrapper.get('.cfg-pager-range').text()).toBe('Sin resultados')
    expect(wrapper.get('.cfg-empty').text()).toContain('Nada coincide')
  })

  it('should filter by the box chosen in the box picker and restore every box', async () => {
    const { wrapper } = mountView([
      mon({ internalName: 'EEVEE', inParty: true, boxIndex: null, boxName: '', boxSlot: null }),
      mon({ internalName: 'CHARIZARD', boxIndex: 0, boxName: 'Caja 1' }),
      mon({ internalName: 'PIKACHU', boxIndex: 1, boxName: 'Caja 2', boxSlot: 0 })
    ])
    await wrapper.findAll('.cfg-scope-tab')[2].trigger('click')
    expect(wrapper.findAll('.cfg-card')).toHaveLength(2)

    const picker = wrapper.get('select[aria-label="Filtrar por caja"]')
    await picker.setValue('1')
    expect(wrapper.findAll('.cfg-card')).toHaveLength(1)
    expect(wrapper.get('.cfg-card').text()).toContain('Pikachu')

    await picker.setValue('all')
    expect(wrapper.findAll('.cfg-card')).toHaveLength(2)
  })

  it('should select an initial instance given by key', async () => {
    const summary = mon({ internalName: 'CHARIZARD', inParty: true })
    const drafts = usePokemonDrafts(new MemoryBackend())
    const wrapper = mount(ConfigureView, {
      props: { summaries: [summary], saveId: 'save:test', drafts, fileName: 'x', initialKey: instanceKeyOf(summary) }
    })
    await flushPromises()
    expect(wrapper.find('.cfg-panel-apply').exists()).toBe(true)
  })

  it('should reset what it evaluated when another save is loaded', async () => {
    const set = await recommendedSetFor('DUSTOX')
    expect(set).toBeTruthy()
    const summary: TeamSummary = {
      ...mon({ internalName: 'DUSTOX', inParty: true, types: ['bug', 'poison'] }),
      raw: {
        __class: 'Pokemon',
        __ivars: {
          '@personalID': 1,
          '@level': 100,
          '@nature': set!.nature ?? 'HARDY',
          '@ability': set!.ability ?? '',
          '@item': set!.item ?? '',
          '@ev': Object.fromEntries(STAT_KEYS.map((k, i) => [k, set!.evs[i] ?? 0])),
          '@iv': Object.fromEntries(STAT_KEYS.map((k, i) => [k, set!.ivs[i] ?? 31])),
          '@moves': set!.moves.map(m => ({ __ivars: { '@id': m.id, '@pp': m.pp, '@ppup': 0 } }))
        }
      }
    }
    const { wrapper, idle } = mountView([summary])
    await idle()
    await flushPromises()
    expect(wrapper.get('.cfg-card').text()).toMatch(/mejor configuración/i)
    expect(wrapper.find('.cfg-alldone').exists()).toBe(true)

    await wrapper.setProps({ saveId: 'save:other' })
    await idle()
    await flushPromises()
    expect(wrapper.findAll('.cfg-card')).toHaveLength(1)
    expect(wrapper.get('.cfg-card').text()).not.toMatch(/mejor configuración/i)
    expect(wrapper.find('.cfg-alldone').exists()).toBe(false)
    expect(wrapper.text()).toContain('1 pendientes')
  })

  it('should open the review when there are drafts', async () => {
    const { wrapper, idle } = mountView([mon({ internalName: 'CHARIZARD', inParty: true })])
    await applyActive(wrapper, idle)
    await wrapper.get('.cfg-review').trigger('click')
    expect(wrapper.emitted('review')).toHaveLength(1)
  })
})
