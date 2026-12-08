import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import Paginator from '../../../../src/components/configure/Paginator.vue'

describe('Paginator', () => {
  it('should show the current range', () => {
    const wrapper = mount(Paginator, { props: { page: 2, totalPages: 3, pageSize: 30, total: 65 } })
    expect(wrapper.get('.cfg-pager-range').text()).toBe('31–60 de 65')
  })

  it('should hide the nav when there is a single page', () => {
    const wrapper = mount(Paginator, { props: { page: 1, totalPages: 1, pageSize: 30, total: 12 } })
    expect(wrapper.find('.cfg-pager-nav').exists()).toBe(false)
  })

  it('should emit page changes within bounds', async () => {
    const wrapper = mount(Paginator, { props: { page: 1, totalPages: 5, pageSize: 30, total: 140 } })
    await wrapper.get('[aria-label="Página siguiente"]').trigger('click')
    expect(wrapper.emitted('update:page')?.[0]).toEqual([2])
    await wrapper.get('[aria-label="Página anterior"]').trigger('click')
    expect(wrapper.emitted('update:page')).toHaveLength(1)
  })
})

describe('Paginator pages', () => {
  const labels = (page: number, totalPages: number) =>
    mount(Paginator, { props: { page, totalPages, pageSize: 10, total: totalPages * 10 } })
      .findAll('.cfg-pager-num').map(b => b.text())

  it('should list every page when there are seven or fewer', () => {
    expect(labels(3, 7)).toEqual(['1', '2', '3', '4', '5', '6', '7'])
  })

  it('should collapse the far pages around the current one', () => {
    expect(labels(1, 20)).toEqual(['1', '2', '…', '20'])
    expect(labels(10, 20)).toEqual(['1', '…', '9', '10', '11', '…', '20'])
    expect(labels(20, 20)).toEqual(['1', '…', '19', '20'])
    expect(labels(3, 20)).toEqual(['1', '2', '3', '4', '…', '20'])
  })

  it('should show an empty message when there are no results', () => {
    const wrapper = mount(Paginator, { props: { page: 1, totalPages: 0, pageSize: 10, total: 0 } })
    expect(wrapper.get('.cfg-pager-range').text()).toBe('Sin resultados')
  })

  it('should emit the chosen page number and ignore gaps and the current page', async () => {
    const wrapper = mount(Paginator, { props: { page: 10, totalPages: 20, pageSize: 10, total: 200 } })
    const buttons = wrapper.findAll('.cfg-pager-num')
    await buttons[0].trigger('click')
    await buttons[1].trigger('click')
    await buttons[3].trigger('click')
    await buttons[6].trigger('click')
    expect(wrapper.emitted('update:page')).toEqual([[1], [20]])
    expect(buttons[1].attributes('disabled')).toBeDefined()
    expect(buttons[3].classes()).toContain('is-active')
  })

  it('should disable the next button on the last page and the previous one on the first', () => {
    const last = mount(Paginator, { props: { page: 5, totalPages: 5, pageSize: 10, total: 50 } })
    expect(last.get('[aria-label="Página siguiente"]').attributes('disabled')).toBeDefined()
    const first = mount(Paginator, { props: { page: 1, totalPages: 5, pageSize: 10, total: 50 } })
    expect(first.get('[aria-label="Página anterior"]').attributes('disabled')).toBeDefined()
  })
})
