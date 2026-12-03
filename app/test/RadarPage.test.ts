import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import RadarPage from '../src/components/RadarPage.vue'
import type { Changes } from '../../types.d.ts'
import { changeItem, radarEntry } from './fixtures.ts'

// Alphabetically by label: alpha, bravo, charlie, delta, echo - the order
// the blips are numbered in. Titles deliberately sort differently.
const entries = [
  radarEntry({ id: 'delta', title: 'Aardvark', quadrant: 'UI', ring: 'STOP', trend: 'negative' }),
  radarEntry({ id: 'bravo', title: 'Beetle', quadrant: 'Tools', ring: 'HOLD', trend: 'stable' }),
  radarEntry({ id: 'alpha', title: 'Cobra', quadrant: 'UI', ring: 'USE', trend: 'positive' }),
  radarEntry({ id: 'charlie', title: 'Dingo', quadrant: 'Technology', ring: 'ADOPT', trend: 'positive', lastChangedRelease: '2026-06' }),
  radarEntry({ id: 'echo', title: 'Eagle', quadrant: 'UI', ring: 'DEPRECATED' })
]

const changes: Changes = {
  previousRelease: '2026-06',
  items: [changeItem({ id: 'a' }), changeItem({ id: 'b', type: 'moved' }), changeItem({ id: 'c', type: 'moved' })]
}

// jsdom doesn't implement scrolling
const scrollIntoView = vi.fn()
beforeEach(() => {
  scrollIntoView.mockClear()
  Element.prototype.scrollIntoView = scrollIntoView
})
enableAutoUnmount(afterEach)

function mountRadar(props: Partial<{ searchQuery: string; preselectId: string; jumpToList: number }> = {}) {
  return mount(RadarPage, { props: { entries, changes, ...props }, attachTo: document.body })
}
type Radar = ReturnType<typeof mountRadar>

/** The technology names of the list view, top to bottom. */
const listed = (w: Radar) => w.findAll('.list-view tbody tr').map((r) => r.findAll('td')[1]!.text())

/** Tile label -> count, as shown above the radar. */
const tiles = (w: Radar) => Object.fromEntries(
  w.findAll('.tile').map((t) => [t.find('.tile-label').text(), Number(t.find('.tile-count').text())])
)

const tile = (w: Radar, label: string) => w.findAll('.tile').find((t) => t.find('.tile-label').text() === label)!

/** A filter chip of one group: 0 quadrant, 1 ring, 2 trend. */
const chip = (w: Radar, group: number, name: string) =>
  w.findAll('.filter-group')[group]!.findAll('button').find((b) => b.text() === name || b.attributes('title') === name)!

const header = (w: Radar, name: string) => w.findAll('.list-view th').find((th) => th.text() === name)!

const blips = (w: Radar) => w.findAll('circle.blip')

describe('RadarPage.vue: radar and list', () => {
  test('draws one blip per technology on the radar, numbered by label', () => {
    const wrapper = mountRadar()
    expect(blips(wrapper)).toHaveLength(4)
    expect(wrapper.findAll('text.blip-number').map((t) => t.element.textContent).sort()).toEqual(['1', '2', '3', '4'])
    expect(listed(wrapper)).toEqual(['Cobra', 'Beetle', 'Dingo', 'Aardvark'])
  })

  test('shows the release a technology last changed in, or "current"', () => {
    const updated = mountRadar().findAll('.list-view tbody tr').map((r) => r.findAll('td')[5]!.text())
    expect(updated).toEqual(['current', 'current', '2026-06', 'current'])
  })

  test('counts the technologies per ring, deprecated ones included in the total', () => {
    expect(tiles(mountRadar())).toEqual({ Total: 5, ADOPT: 1, USE: 1, HOLD: 1, STOP: 1, Deprecated: 1 })
  })

  test('summarizes the changes since the previous release', () => {
    const text = mountRadar().find('.side-cards').text().replace(/\s+/g, ' ')
    expect(text).toContain('Changes since 2026-06: ✦ 1 new · → 2 moved to next ring · ⊘ 0 deprecated')
  })
})

describe('RadarPage.vue: filters and search', () => {
  test('a quadrant filter applies to blips, list and counts', async () => {
    const wrapper = mountRadar()
    await chip(wrapper, 0, 'UI').trigger('click')
    expect(listed(wrapper)).toEqual(['Cobra', 'Aardvark'])
    expect(blips(wrapper)).toHaveLength(2)
    expect(tiles(wrapper)).toEqual({ Total: 3, ADOPT: 0, USE: 1, HOLD: 0, STOP: 1, Deprecated: 1 })
    // the only deprecated technology is a UI one
    await chip(wrapper, 0, 'Tools').trigger('click')
    expect(tiles(wrapper)).toEqual({ Total: 1, ADOPT: 0, USE: 0, HOLD: 1, STOP: 0, Deprecated: 0 })
  })

  test('a ring tile filters the ring and a second click removes the filter', async () => {
    const wrapper = mountRadar()
    await tile(wrapper, 'HOLD').trigger('click')
    expect(listed(wrapper)).toEqual(['Beetle'])
    // the counts stay those of all rings
    expect(tiles(wrapper).ADOPT).toBe(1)
    await tile(wrapper, 'HOLD').trigger('click')
    expect(listed(wrapper)).toHaveLength(4)
  })

  test('a trend filter changes the counts but not the deprecated one', async () => {
    const wrapper = mountRadar()
    await chip(wrapper, 2, 'positive').trigger('click')
    expect(listed(wrapper)).toEqual(['Cobra', 'Dingo'])
    expect(tiles(wrapper)).toEqual({ Total: 3, ADOPT: 1, USE: 1, HOLD: 0, STOP: 0, Deprecated: 1 })
  })

  test('the search above the list filters the list only, keeping radar and numbers', async () => {
    const wrapper = mountRadar()
    const search = wrapper.find('.list-search')
    const type = async (value: string) => {
      ;(search.element as HTMLInputElement).value = value
      await search.trigger('input')
    }
    await type('  DIN ')
    expect(listed(wrapper)).toEqual(['Dingo'])
    expect(wrapper.find('.list-view tbody td').text()).toBe('3')
    expect(blips(wrapper)).toHaveLength(4)
    await type('')
    expect(listed(wrapper)).toHaveLength(4)
  })

  test('the search narrows by title, ignoring case, and renumbers the blips', async () => {
    const wrapper = mountRadar({ searchQuery: '  DIN ' })
    expect(listed(wrapper)).toEqual(['Dingo'])
    expect(wrapper.find('text.blip-number').element.textContent).toBe('1')
    await wrapper.setProps({ searchQuery: '' })
    expect(listed(wrapper)).toHaveLength(4)
  })
})

describe('RadarPage.vue: sorting the list', () => {
  test('sorts by title and reverses on a second click', async () => {
    const wrapper = mountRadar()
    await header(wrapper, 'Technology').trigger('click')
    expect(listed(wrapper)).toEqual(['Aardvark', 'Beetle', 'Cobra', 'Dingo'])
    await header(wrapper, 'Technology').trigger('click')
    expect(listed(wrapper)).toEqual(['Dingo', 'Cobra', 'Beetle', 'Aardvark'])
  })

  test('sorts rings in radar order, not alphabetically', async () => {
    const wrapper = mountRadar()
    await header(wrapper, 'Ring').trigger('click')
    expect(listed(wrapper)).toEqual(['Dingo', 'Cobra', 'Beetle', 'Aardvark'])
  })
})

describe('RadarPage.vue: selecting and opening a technology', () => {
  test('a click on a list row shows it in the side card, from where it can be opened', async () => {
    const wrapper = mountRadar()
    await wrapper.findAll('.list-view tbody tr')[1]!.trigger('click')
    const side = wrapper.find('.side-cards')
    expect(side.html()).toContain('title-text="Selected technology"')
    expect(side.html()).toContain('subtitle-text="Beetle"')
    await side.find('ui5-button').trigger('click')
    expect(wrapper.emitted('open-detail')).toEqual([['bravo']])
  })

  test('a click on a blip selects it', async () => {
    const wrapper = mountRadar()
    await blips(wrapper)[0]!.trigger('click')
    expect(wrapper.find('.list-view tr.selected').exists()).toBe(true)
  })

  test('a click on a name in the list opens the detail page', async () => {
    const wrapper = mountRadar()
    await wrapper.find('.list-view tbody a').trigger('click')
    expect(wrapper.emitted('open-detail')).toEqual([['alpha']])
  })

  test('preselects the technology it is given', () => {
    const wrapper = mountRadar({ preselectId: 'charlie' })
    expect(wrapper.find('.side-cards').html()).toContain('subtitle-text="Dingo"')
  })

  test('hovering a blip shows its tooltip until the pointer leaves', async () => {
    const wrapper = mountRadar()
    await blips(wrapper)[0]!.trigger('mouseenter')
    expect(wrapper.find('.blip-tooltip').exists()).toBe(true)
    // the chart is redrawn on hover, so the blip is a new element
    await blips(wrapper)[0]!.trigger('mouseleave')
    expect(wrapper.find('.blip-tooltip').exists()).toBe(false)
  })

  test('the Deprecated tile opens the deprecated page', async () => {
    const wrapper = mountRadar()
    await tile(wrapper, 'Deprecated').trigger('click')
    expect(wrapper.emitted('open-deprecated')).toHaveLength(1)
  })
})

describe('RadarPage.vue: fullscreen and list jump', () => {
  test('fullscreen shows the legends per quadrant instead of tiles and list; Escape leaves', async () => {
    const wrapper = mountRadar()
    await wrapper.find('.fullscreen-toggle').trigger('click')
    expect(wrapper.find('.tiles').exists()).toBe(false)
    expect(wrapper.find('.list-view').exists()).toBe(false)
    const legends = Object.fromEntries(wrapper.findAll('.legend-block').map(
      (b) => [b.find('h4').text(), b.findAll('li').map((li) => li.text())]
    ))
    expect(legends).toEqual({ UI: ['1alpha', '4delta'], Tools: ['2bravo'], Technology: ['3charlie'], Frameworks: [] })

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.find('.tiles').exists()).toBe(true)
    expect(wrapper.find('.legend-block').exists()).toBe(false)
  })

  test('scrolls to the list when asked to, but not on a normal visit', async () => {
    mountRadar()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(scrollIntoView).not.toHaveBeenCalled()

    mountRadar({ jumpToList: 1 })
    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1))
  })
})

describe('RadarPage: propose change', () => {
  const dialog = (w: Radar) => w.find('ui5-dialog.propose-dialog')

  test('a "Propose change" button sits above the list and opens the dialog', async () => {
    const w = mountRadar()
    const button = w.find('.propose-button')
    expect(button.text()).toBe('Propose change')
    expect(button.element.compareDocumentPosition(w.find('.list-view').element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // the UI5 elements aren't registered in jsdom, so `open` stays an attribute
    expect(dialog(w).attributes('open')).toBe('false')
    await button.trigger('click')
    expect(dialog(w).attributes('open')).toBe('true')

    await dialog(w).trigger('close')
    expect(dialog(w).attributes('open')).toBe('false')
  })

  test('the dialog points to CONTRIBUTING.md and offers the GitHub issue link', () => {
    const hrefs = mountRadar().findAll('.propose-dialog a').map((a) => a.attributes('href')!)
    expect(hrefs.some((h) => h.endsWith('/CONTRIBUTING.md'))).toBe(true)
    expect(hrefs.filter((h) => h.endsWith('/issues/new'))).toHaveLength(1)
  })

  test('the button is hidden in fullscreen', async () => {
    const w = mountRadar()
    await w.find('.fullscreen-toggle').trigger('click')
    expect(w.find('.propose-button').exists()).toBe(false)
  })
})

describe('RadarPage: propose change form', () => {
  test('the dialog links to the Microsoft form under its own headline', () => {
    const w = mountRadar()
    const headlines = w.findAll('.propose-dialog h3').map((h) => h.text())
    expect(headlines).toEqual(['Submit via GitHub', 'Submit via form'])
    expect(w.findAll('.propose-dialog a').map((a) => a.attributes('href'))).toContain('https://forms.cloud.microsoft/r/dUJLw00yNw')
    expect(w.find('.propose-dialog').text()).not.toContain('vendor-independent')
  })
})
