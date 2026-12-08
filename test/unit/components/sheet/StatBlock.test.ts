import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import StatBlock from '../../../../src/components/sheet/StatBlock.vue'

const base = {
  baseStats: [80, 100, 123, 122, 120, 80],
  evs: [252, 0, 252, 0, 4, 0],
  ivs: [31, 31, 31, 31, 31, 31]
}

describe('StatBlock', () => {
  it('should render six base-stat bars by default', () => {
    const wrapper = mount(StatBlock, { props: base })
    expect(wrapper.findAll('[role="progressbar"]').length).toBeGreaterThanOrEqual(6)
  })

  it('should expose Base, EVs and IVs by default', () => {
    const wrapper = mount(StatBlock, { props: base })
    const triggers = wrapper.findAll('.sheet-seg-item').map(t => t.text())
    expect(triggers).toEqual(['Base', 'EVs', 'IVs'])
  })

  it('should still support hiding the IVs tab via the showIvs prop', () => {
    const wrapper = mount(StatBlock, { props: { ...base, showIvs: false } })
    const triggers = wrapper.findAll('.sheet-seg-item').map(t => t.text())
    expect(triggers).toEqual(['Base', 'EVs'])
  })

  it('should not render a total or a recommended-distribution box', () => {
    const wrapper = mount(StatBlock, { props: base })
    expect(wrapper.find('.sheet-stats-total').exists()).toBe(false)
    expect(wrapper.find('.sheet-stats-rec').exists()).toBe(false)
  })
})

describe('StatBlock tabs', () => {
  async function select(wrapper: ReturnType<typeof mount>, label: string) {
    const trigger = wrapper.findAll('.sheet-seg-item').find(t => t.text() === label)!
    await trigger.trigger('mousedown', { button: 0, ctrlKey: false })
    await wrapper.vm.$nextTick()
  }

  it('should show the EV values scaled to 252 when the EVs tab is selected', async () => {
    const wrapper = mount(StatBlock, { props: base, attachTo: document.body })
    await select(wrapper, 'EVs')
    const values = wrapper.findAll('.hud-stat-val').map(v => v.text())
    expect(values).toEqual(['252', '0', '252', '0', '4', '0'])
    expect(wrapper.find('[aria-label="EV PS: 252 de 252"]').exists()).toBe(true)
    const fills = wrapper.findAll('.hud-stat-fill').map(f => f.attributes('style') ?? '')
    expect(fills[0]).toContain('width: 100%')
    expect(fills[4]).toContain('width: 2%')
    wrapper.unmount()
  })

  it('should show the IV values scaled to 31 when the IVs tab is selected', async () => {
    const wrapper = mount(StatBlock, { props: { ...base, ivs: [31, 0, 15, 31, 31, 31] }, attachTo: document.body })
    await select(wrapper, 'IVs')
    expect(wrapper.findAll('.hud-stat-val').map(v => v.text())).toEqual(['31', '0', '15', '31', '31', '31'])
    expect(wrapper.find('[aria-label="IV Ataque: 0 de 31"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should treat missing values as zero and clamp bars to the maximum', async () => {
    const wrapper = mount(StatBlock, { props: { ...base, evs: [300], ivs: [] }, attachTo: document.body })
    await select(wrapper, 'EVs')
    const fills = wrapper.findAll('.hud-stat-fill').map(f => f.attributes('style') ?? '')
    expect(fills[0]).toContain('width: 100%')
    expect(fills[1]).toContain('width: 0%')
    wrapper.unmount()
  })

  it('should return to the base tab when IVs get hidden while selected', async () => {
    const wrapper = mount(StatBlock, { props: base, attachTo: document.body })
    await select(wrapper, 'IVs')
    await wrapper.setProps({ showIvs: false })
    await flushPromises()
    expect(wrapper.findAll('.sheet-seg-item').map(t => t.text())).toEqual(['Base', 'EVs'])
    expect(wrapper.findAll('.sheet-seg-item')[0].attributes('aria-selected')).toBe('true')
    expect(wrapper.findAll('.hud-stat-val').map(v => v.text())).toEqual(['80', '100', '123', '122', '120', '80'])
    wrapper.unmount()
  })
})
