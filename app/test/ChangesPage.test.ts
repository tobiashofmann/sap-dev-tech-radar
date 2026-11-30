import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, test, vi } from 'vitest'
import ChangesPage from '../src/components/ChangesPage.vue'
import type { RadarEntry } from '../../types.d.ts'
import { changeItem, radarEntry } from './fixtures.ts'

const current = [
  radarEntry({ id: 'moved', ring: 'HOLD' }),
  radarEntry({ id: 'same', ring: 'USE' }),
  radarEntry({ id: 'gone', ring: 'DEPRECATED' }),
  radarEntry({ id: 'added', ring: 'ADOPT' })
]
const older = [
  radarEntry({ id: 'moved', ring: 'USE' }),
  radarEntry({ id: 'same', ring: 'USE' }),
  radarEntry({ id: 'gone', ring: 'STOP' })
]

function mountChanges({ viewing = 'current', entries = current, releases = {} as Record<string, RadarEntry[]>, fetch = vi.fn(async (_version: string) => {}) } = {}) {
  return mount(ChangesPage, {
    props: {
      entries,
      changes: { previousRelease: '2026-06', items: [changeItem({ id: 'precomputed' })] },
      releaseDate: viewing === 'current' ? '2026-12-draft' : viewing,
      pastReleases: ['2026-06', '2025-12'],
      viewingVersion: viewing,
      releaseEntries: (version: string) => (version === 'current' ? current : releases[version] ?? null),
      fetchPastRelease: fetch
    }
  })
}

/** Picks a release in the "Compare with" select. */
async function compareWith(wrapper: ReturnType<typeof mountChanges>, version: string) {
  const select = wrapper.find('.compare-select')
  ;(select.element as HTMLInputElement).value = version
  await select.trigger('change')
  await flushPromises()
}

const rows = (wrapper: ReturnType<typeof mountChanges>) =>
  wrapper.findAll('.changes-table tbody tr').map((r) => r.findAll('td').slice(0, 3).map((td) => td.text()).join(' | '))

describe('ChangesPage.vue', () => {
  test('shows the precomputed changes against the previous release', () => {
    expect(rows(mountChanges())).toEqual(['Title precomputed | UI | ✦ New'])
  })

  test('compares with another release: new, moved and deprecated, ordered by ring', async () => {
    const wrapper = mountChanges({ releases: { '2025-12': older } })
    await compareWith(wrapper, '2025-12')
    expect(rows(wrapper)).toEqual([
      'Title added | UI | ✦ New',
      'Title moved | UI | → Next ring',
      'Title gone | UI | ⊘ Deprecated'
    ])
    expect(wrapper.find('h1').text()).toContain('since 2025-12')
  })

  test('looking forward from an archived release treats the later release as "now"', async () => {
    const wrapper = mountChanges({ viewing: '2025-12', entries: older })
    await compareWith(wrapper, 'current')
    expect(rows(wrapper)).toContain('Title added | UI | ✦ New')
    expect(wrapper.find('h1').text()).toContain('up to current (draft)')
  })

  test('filters by kind of change', async () => {
    const wrapper = mountChanges({ releases: { '2025-12': older } })
    await compareWith(wrapper, '2025-12')
    await wrapper.findAll('button.chip').find((b) => b.text() === 'Deprecated')!.trigger('click')
    expect(rows(wrapper)).toEqual(['Title gone | UI | ⊘ Deprecated'])
  })

  test('fetches a release that is not loaded yet and reports a failure', async () => {
    const fetch = vi.fn(async (_version: string) => { throw new Error('404 Not Found') })
    const wrapper = mountChanges({ fetch })
    await compareWith(wrapper, '2025-12')
    expect(fetch).toHaveBeenCalledWith('2025-12')
    expect(wrapper.find('[role="alert"]').text()).toBe('Could not load release 2025-12 for comparison: 404 Not Found')
  })
})
