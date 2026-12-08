import { describe, it, expect, beforeAll } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AppHeader from '../../../src/components/AppHeader.vue'
import { loadSpeciesIndex } from '../../../src/lib/engine'

const expectedMatches = async (text: string) =>
  (await loadSpeciesIndex()).filter(e => e.name.toLowerCase().includes(text)).slice(0, 40)

async function mountHeader() {
  const wrapper = mount(AppHeader, { props: { view: 'pokedex' } })
  await flushPromises()
  return wrapper
}

describe('AppHeader navigation', () => {
  it('should mark the active section', () => {
    const dex = mount(AppHeader, { props: { view: 'pokedex' } })
    const buttons = dex.findAll('.hud-toggle button')
    expect(buttons[0].classes()).toContain('is-active')
    expect(buttons[1].classes()).not.toContain('is-active')

    const save = mount(AppHeader, { props: { view: 'save' } })
    expect(save.findAll('.hud-toggle button')[1].classes()).toContain('is-active')
  })

  it('should emit update:view with the chosen section', async () => {
    const wrapper = mount(AppHeader, { props: { view: 'pokedex' } })
    await wrapper.findAll('.hud-toggle button')[1].trigger('click')
    expect(wrapper.emitted('update:view')?.[0]).toEqual(['save'])
    await wrapper.findAll('.hud-toggle button')[0].trigger('click')
    expect(wrapper.emitted('update:view')?.[1]).toEqual(['pokedex'])
  })
})

describe('AppHeader search', () => {
  beforeAll(async () => { await loadSpeciesIndex() })

  it('should match a species by its National Dex number', async () => {
    const wrapper = await mountHeader()
    await wrapper.get('input[type="text"]').setValue('#6')
    await new Promise(r => setTimeout(r, 220))
    await flushPromises()
    const items = wrapper.findAll('.search-drop-item')
    expect(items).toHaveLength(1)
    expect(items[0].text()).toContain('006')
  })
})

describe('AppHeader search interaction', () => {
  beforeAll(async () => { await loadSpeciesIndex() })

  async function search(wrapper: Awaited<ReturnType<typeof mountHeader>>, text: string) {
    await wrapper.get('input[type="text"]').setValue(text)
    await new Promise(r => setTimeout(r, 220))
    await flushPromises()
  }

  it('should emit the debounced search term', async () => {
    const wrapper = await mountHeader()
    await search(wrapper, 'char')
    expect(wrapper.emitted('search')).toEqual([['char']])
  })

  it('should list matches by name with their padded number and a result counter', async () => {
    const wrapper = await mountHeader()
    await search(wrapper, 'char')
    const items = wrapper.findAll('.search-drop-item')
    expect(items.length).toBeGreaterThan(0)
    expect(items.length).toBeLessThanOrEqual(40)
    expect(wrapper.get('.hud-search-head').text()).toMatch(/^\d+ resultados$/)
    expect(items[0].get('.search-drop-num').text()).toMatch(/^\d{3}$/)
  })

  it('should explain when nothing matches', async () => {
    const wrapper = await mountHeader()
    await search(wrapper, 'zzzzzz')
    expect(wrapper.get('.hud-search-empty').text()).toContain('Sin coincidencias')
    await wrapper.get('input[type="text"]').trigger('keydown', { key: 'ArrowDown' })
    await wrapper.get('input[type="text"]').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('select')).toBeUndefined()
  })

  it('should pick the highlighted result with Enter after moving with the arrow keys', async () => {
    const wrapper = await mountHeader()
    await search(wrapper, 'char')
    const input = wrapper.get('input[type="text"]')
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.findAll('.search-drop-item')[1].classes()).toContain('is-highlight')
    await input.trigger('keydown', { key: 'ArrowUp' })
    await input.trigger('keydown', { key: 'ArrowUp' })
    const items = wrapper.findAll('.search-drop-item')
    expect(items[items.length - 1].classes()).toContain('is-highlight')
    await input.trigger('keydown', { key: 'Enter' })
    const expected = await expectedMatches('char')
    expect(wrapper.emitted('select')).toEqual([[expected[items.length - 1].internalName]])
    expect((input.element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('.hud-search-drop').exists()).toBe(false)
  })

  it('should pick a result with the mouse and highlight on hover', async () => {
    const wrapper = await mountHeader()
    await search(wrapper, 'char')
    const items = wrapper.findAll('.search-drop-item')
    await items[2].trigger('mouseenter')
    expect(items[2].classes()).toContain('is-highlight')
    await items[2].trigger('mousedown')
    const expected = await expectedMatches('char')
    expect(wrapper.emitted('select')).toEqual([[expected[2].internalName]])
  })

  it('should close the dropdown on Escape and clear everything when the input is emptied', async () => {
    const wrapper = await mountHeader()
    await search(wrapper, 'char')
    await wrapper.get('input[type="text"]').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('.hud-search-drop').exists()).toBe(false)
    await wrapper.get('input[type="text"]').trigger('focus')
    expect(wrapper.find('.hud-search-drop').exists()).toBe(true)
    await wrapper.get('input[type="text"]').setValue('  ')
    expect(wrapper.find('.hud-search-drop').exists()).toBe(false)
    expect(wrapper.emitted('search')?.at(-1)).toEqual([''])
  })

  it('should close the dropdown when focus leaves the search area but not when it moves inside', async () => {
    const wrapper = mount(AppHeader, { props: { view: 'pokedex' }, attachTo: document.body })
    await flushPromises()
    await search(wrapper, 'char')
    const area = wrapper.get('.hud-search')
    await area.trigger('focusout', { relatedTarget: wrapper.get('input[type="text"]').element })
    expect(wrapper.find('.hud-search-drop').exists()).toBe(true)
    await area.trigger('focusout', { relatedTarget: document.body })
    expect(wrapper.find('.hud-search-drop').exists()).toBe(false)
    await wrapper.get('input[type="text"]').trigger('focus')
    await area.trigger('focusout', { relatedTarget: null })
    expect(wrapper.find('.hud-search-drop').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should search by number with different prefixes', async () => {
    for (const text of ['n.º 25', '25', 'no. 25', '#25']) {
      const wrapper = await mountHeader()
      await search(wrapper, text)
      expect(wrapper.findAll('.search-drop-item')).toHaveLength(1)
      expect(wrapper.get('.search-drop-num').text()).toBe('025')
    }
  })
})
