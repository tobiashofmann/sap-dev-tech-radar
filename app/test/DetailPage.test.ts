import { mount } from '@vue/test-utils'
import { describe, expect, test } from 'vitest'
import DetailPage from '../src/components/DetailPage.vue'
import type { RadarEntry } from '../../types.d.ts'
import { radarEntry } from './fixtures.ts'

function mountDetail(entry: RadarEntry) {
  return mount(DetailPage, { props: { entry, allEntries: [entry] } })
}

describe('DetailPage.vue: ring history', () => {
  test('marks the latest release as "now" while the ring is unchanged', () => {
    const wrapper = mountDetail(radarEntry({
      id: 'a',
      ring: 'USE',
      releaseHistory: [{ release: '2025-12', ring: 'ADOPT' }, { release: '2026-06', ring: 'USE' }]
    }))
    expect(wrapper.findAll('.timeline-item .release').map((e) => e.text())).toEqual(['2025-12', '2026-06'])
    expect(wrapper.find('.timeline-item.now').text()).toContain('2026-06')
    expect(wrapper.text()).toContain('Previous ring: ADOPT')
    expect(wrapper.text()).toContain('Last change: 2026-06')
  })

  test('appends the current ring if it changed since the latest release', () => {
    const wrapper = mountDetail(radarEntry({ id: 'a', ring: 'HOLD', releaseHistory: [{ release: '2026-06', ring: 'USE' }] }))
    expect(wrapper.findAll('.timeline-item .release').map((e) => e.text())).toEqual(['2026-06', 'now'])
    expect(wrapper.text()).toContain('Last change: current (not yet released)')
  })

  test('shows at most the last five positions', () => {
    const releaseHistory = ['2024-06', '2024-12', '2025-06', '2025-12', '2026-06', '2026-12']
      .map((release) => ({ release, ring: 'USE' as const }))
    const wrapper = mountDetail(radarEntry({ id: 'a', releaseHistory }))
    expect(wrapper.findAll('.timeline-item')).toHaveLength(5)
    expect(wrapper.find('.timeline-item .release').text()).toBe('2024-12')
  })
})

describe('DetailPage.vue: links', () => {
  test('shows the vote link apart from the references, with the host name', () => {
    const wrapper = mountDetail(radarEntry({
      id: 'a',
      links: [
        { name: 'Docs', url: 'https://www.example.com/docs' },
        { name: 'Ring proposal & vote', url: 'https://example.com/vote' }
      ]
    }))
    const references = wrapper.findAll('.reference-chip')
    expect(references).toHaveLength(1)
    expect(references[0]!.text()).toContain('Docs example.com')
    expect(wrapper.find('.what-to-do-card a').attributes('href')).toBe('https://example.com/vote')
  })
})
