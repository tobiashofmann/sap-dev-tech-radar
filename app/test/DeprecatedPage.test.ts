import { mount } from '@vue/test-utils'
import { describe, expect, test } from 'vitest'
import DeprecatedPage from '../src/components/DeprecatedPage.vue'
import { radarEntry } from './fixtures.ts'

const entries = [
  radarEntry({ id: 'zeta', title: 'Zeta', ring: 'DEPRECATED', since: '2026-06' }),
  radarEntry({ id: 'live', title: 'Live', ring: 'ADOPT' }),
  radarEntry({ id: 'alpha', title: 'Alpha', ring: 'DEPRECATED', since: '2026-12' })
]

describe('DeprecatedPage.vue', () => {
  test('lists only deprecated technologies, sorted by title, with their release', () => {
    const rows = mount(DeprecatedPage, { props: { entries } }).findAll('tbody tr')
    expect(rows.map((r) => r.find('td').text())).toEqual(['Alpha', 'Zeta'])
    expect(rows[0]!.text()).toContain('2026-12')
  })

  test('opens a technology and returns to the radar', async () => {
    const wrapper = mount(DeprecatedPage, { props: { entries } })
    await wrapper.find('tbody tr').trigger('click')
    await wrapper.find('.breadcrumb a').trigger('click')
    expect(wrapper.emitted('open-detail')).toEqual([['alpha']])
    expect(wrapper.emitted('back')).toHaveLength(1)
  })
})
