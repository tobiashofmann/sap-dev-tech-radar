import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, test, vi } from 'vitest'
import App from '../src/App.vue'
import { radarEntry, releaseData } from './fixtures.ts'

const data = releaseData([radarEntry({ id: 'abapcloud', title: 'ABAP Cloud' })])

/** Answers the app's two requests; data.json fails if `dataStatus` isn't 200. */
function stubFetch(dataStatus = 200) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('releases-manifest.json')) {
      return new Response(JSON.stringify(['2025-12', '2026-06']))
    }
    return new Response(JSON.stringify(data), { status: dataStatus })
  }))
}

/** Mounts the app at a path; the radar page (D3, real layout) is stubbed. */
async function mountApp(path = '/') {
  window.history.pushState({}, '', path)
  const wrapper = mount(App, { global: { stubs: { RadarPage: true } } })
  await flushPromises()
  return wrapper
}

enableAutoUnmount(afterEach)

describe('App.vue', () => {
  test('shows the release and offers past releases newest first', async () => {
    stubFetch()
    const wrapper = await mountApp()
    expect(wrapper.find('h1 small').text()).toContain('2026-12-draft')
    expect(wrapper.findAll('ui5-option').map((o) => o.attributes('value'))).toEqual(['current', '2026-06', '2025-12'])
  })

  test('shows the version of the root package.json in the info dialog', async () => {
    stubFetch()
    const wrapper = await mountApp()
    expect(wrapper.find('.info-grid').text()).toContain(__APP_VERSION__)
  })

  test('opens the detail page of a deep link', async () => {
    stubFetch()
    const wrapper = await mountApp('/details/abapcloud')
    expect(wrapper.find('.detail-page h1').text()).toBe('ABAP Cloud')
  })

  test('falls back to the radar for an unknown technology', async () => {
    stubFetch()
    const wrapper = await mountApp('/details/does-not-exist')
    expect(wrapper.find('.detail-page').exists()).toBe(false)
    expect(wrapper.find('radar-page-stub').exists()).toBe(true)
  })

  test('switches the view with the tabs and the address', async () => {
    stubFetch()
    const wrapper = await mountApp()
    await wrapper.findAll('.tabs button').find((b) => b.text() === 'Changes')!.trigger('click')
    expect(window.location.pathname).toBe('/changes')
    expect(wrapper.find('.changes-page').exists()).toBe(true)
  })

  test('explains what to do if data.json cannot be loaded', async () => {
    stubFetch(404)
    const wrapper = await mountApp()
    expect(wrapper.find('.error').text()).toContain('npm run conv')
  })
})
