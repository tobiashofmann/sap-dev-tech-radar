import fs from 'node:fs'
import { test as base, expect, type Page } from '@playwright/test'
import type { RadarEntry, ReleaseData } from '../../types.d.ts'

// Every expectation is derived from the converted data the app is showing, so
// that changing definitions/**/*.toml never breaks these tests.
const radarDir = new URL('../../radar/', import.meta.url)
const readJson = <T>(path: string): T => JSON.parse(fs.readFileSync(new URL(path, radarDir), 'utf8')) as T

const data = readJson<ReleaseData>('data.json')
const pastReleases = fs.existsSync(new URL('releases/manifest.json', radarDir))
  ? readJson<string[]>('releases/manifest.json')
  : []

const onRadar = data.entries.filter((e) => e.ring !== 'DEPRECATED')
const deprecated = data.entries.filter((e) => e.ring === 'DEPRECATED')
const sample: RadarEntry = onRadar[0]!

/** Fails a test if the page throws or logs an error while it runs. */
const test = base.extend<{ noPageErrors: void }>({
  noPageErrors: [async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    await use()
    expect(errors).toEqual([])
  }, { auto: true }]
})

const blips = (page: Page) => page.locator('circle.blip')
const rows = (page: Page) => page.locator('.list-view tbody tr')
const tileCount = (page: Page, label: string) =>
  page.locator('.tile', { has: page.locator('.tile-label', { hasText: new RegExp(`^${label}$`) }) }).locator('.tile-count')
/** The list row of exactly this technology (a title can be part of another). */
const rowLink = (page: Page, title: string) => rows(page).getByRole('link', { name: title, exact: true })

test.describe('radar overview', () => {
  test('shows every technology with its blip, list row and counts', async ({ page }) => {
    await page.goto('./')
    await expect(blips(page)).toHaveCount(onRadar.length)
    await expect(rows(page)).toHaveCount(onRadar.length)
    await expect(tileCount(page, 'Total')).toHaveText(String(data.entries.length))
    await expect(tileCount(page, 'Deprecated')).toHaveText(String(deprecated.length))
    for (const label of ['ADOPT', 'USE', 'HOLD', 'STOP', 'UI', 'Technology', 'Tools', 'Frameworks']) {
      await expect(page.locator('.radar-chart text', { hasText: new RegExp(`^${label}$`) })).toBeVisible()
    }
  })

  test('filters by quadrant and ring', async ({ page }) => {
    await page.goto('./')
    const filters = page.locator('.filters')
    await filters.getByRole('button', { name: sample.quadrant, exact: true }).click()
    await filters.getByRole('button', { name: sample.ring, exact: true }).click()
    const expected = onRadar.filter((e) => e.quadrant === sample.quadrant && e.ring === sample.ring)
    await expect(blips(page)).toHaveCount(expected.length)
    await expect(rows(page)).toHaveCount(expected.length)
  })

  test('searches by title', async ({ page }) => {
    await page.goto('./')
    await page.locator('ui5-input.search input').fill(sample.title)
    const expected = onRadar.filter((e) => e.title.toLowerCase().includes(sample.title.toLowerCase()))
    await expect(rows(page)).toHaveCount(expected.length)
  })

  test('shows a tooltip on hover and the technology on click', async ({ page }) => {
    await page.goto('./')
    await expect(blips(page)).toHaveCount(onRadar.length)
    // blips may overlap, so address one by its search result instead of its place
    await page.locator('ui5-input.search input').fill(sample.title)
    await expect(rowLink(page, sample.title)).toBeVisible()
    const blip = blips(page).first()
    await blip.hover({ force: true })
    await expect(page.locator('.blip-tooltip')).toBeVisible()
    await blip.click({ force: true })
    await expect(page.locator('.list-view tr.selected')).toHaveCount(1)
    await page.locator('.side-cards ui5-button').click()
    await expect(page).toHaveURL(/\/details\//)
  })

  test('opens fullscreen with a legend and leaves it with Escape', async ({ page }) => {
    await page.goto('./')
    await expect(blips(page)).toHaveCount(onRadar.length)
    await page.locator('.fullscreen-toggle').click()
    await expect(page.locator('.legend-block li')).toHaveCount(onRadar.length)
    await expect(page.locator('.list-view')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.locator('.list-view')).toBeVisible()
  })

  test('the List tab scrolls to the list', async ({ page }) => {
    await page.goto('./')
    await page.locator('.tabs').getByRole('button', { name: 'List' }).click()
    await expect(page).toHaveURL(/#technologies$/)
    // the head of the list is already visible at the bottom edge on load, so
    // check that it moved to the top of the window
    await expect.poll(() => page.locator('.table-wrap').evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(50)
  })
})

test.describe('technology details', () => {
  test('opens from the list, survives a reload and goes back', async ({ page }) => {
    await page.goto('./')
    await rowLink(page, sample.title).first().click()
    const heading = page.locator('.detail-page h1')
    await expect(heading).toHaveText(sample.title)
    await expect(page).toHaveURL(/\/details\//)

    await page.reload()
    await expect(heading).toHaveText(sample.title)

    await page.goBack()
    await expect(blips(page)).toHaveCount(onRadar.length)
  })

  test('opens from a deep link and shows the technology on the radar again', async ({ page }) => {
    await page.goto(`./details/${encodeURIComponent(sample.id)}`)
    await expect(page.locator('.detail-page h1')).toHaveText(sample.title)
    await page.getByRole('link', { name: 'Show on full radar' }).click()
    await expect(page.locator('.side-cards ui5-card-header').first()).toHaveAttribute('subtitle-text', sample.title)
  })
})

test.describe('changes and past releases', () => {
  test('lists the changes of the current release', async ({ page }) => {
    await page.goto('./')
    await page.locator('.tabs').getByRole('button', { name: 'Changes' }).click()
    await expect(page).toHaveURL(/\/changes$/)
    if (data.changes.items.length) {
      await expect(page.locator('.changes-table tbody tr')).toHaveCount(data.changes.items.length)
    } else {
      await expect(page.locator('.changes-table .empty')).toBeVisible()
    }
  })

  test('shows an archived release picked in the release selector', async ({ page }) => {
    test.skip(!pastReleases.length, 'no release tags, so nothing is archived')
    const version = pastReleases.at(-1)!
    const archived = readJson<ReleaseData>(`releases/${version}/data.json`)
    await page.goto('./')
    await page.locator('.release-select').click()
    // by value: right after a release is tagged, the current data carries the
    // same label as that newest archived release
    await page.locator(`.release-select ui5-option[value="${version}"]`).click()
    await expect(page.locator('.historical-notice')).toContainText(version)
    await expect(blips(page)).toHaveCount(archived.entries.filter((e) => e.ring !== 'DEPRECATED').length)

    await page.getByRole('link', { name: 'Back to current' }).click()
    await expect(page.locator('.historical-notice')).toHaveCount(0)
    await expect(blips(page)).toHaveCount(onRadar.length)
  })
})

test.describe('further pages', () => {
  test('lists the deprecated technologies', async ({ page }) => {
    await page.goto('./')
    await page.locator('.tile', { hasText: 'Deprecated' }).click()
    await expect(page).toHaveURL(/\/deprecated$/)
    await expect(page.locator('.deprecated-table tbody tr')).toHaveCount(deprecated.length)
  })

  for (const { link, path, content } of [
    { link: 'More about the tech radar', path: 'about', content: '.about-page' },
    { link: 'Privacy notice', path: 'privacy', content: '.privacy-page' }
  ]) {
    test(`reaches the ${path} page through the info dialog`, async ({ page }) => {
      await page.goto('./')
      await page.locator('.info-button').click()
      await page.getByRole('link', { name: link }).click()
      await expect(page).toHaveURL(new RegExp(`/${path}$`))
      await expect(page.locator(content)).toBeVisible()
      await page.locator(`${content} .breadcrumb a`).click()
      await expect(blips(page)).toHaveCount(onRadar.length)
    })
  }

  test('shows the project version in the info dialog', async ({ page }) => {
    const { version } = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }
    await page.goto('./')
    await page.locator('.info-button').click()
    await expect(page.locator('.info-grid')).toContainText(version)
  })
})

// Everything up to 743px wide (below the smallest iPad) gets the phone
// layout: checked on a small phone in portrait and a phone in landscape.
for (const viewport of [{ width: 360, height: 780 }, { width: 667, height: 375 }]) test.describe(`smartphone layout, ${viewport.width}px wide`, () => {
  test.use({ viewport, hasTouch: true, isMobile: true })

  /**
   * Elements wider than the screen, scrolling sideways inside it, or cut
   * off at the edge of the ui5-card around them (which clips its content).
   */
  const sidewaysOverflow = (page: Page) => page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const found: string[] = []
    if (document.documentElement.scrollWidth > width) {
      found.push(`page: ${document.documentElement.scrollWidth}px`)
    }
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (/(auto|scroll)/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1) {
        found.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')}: ${el.scrollWidth}px`)
      }
      const card = el.parentElement?.closest('ui5-card')
      const right = el.getBoundingClientRect().right
      // text cut off on purpose (an ellipsis inside its own overflow: hidden box) is fine
      let clippedBefore = false
      for (let p = el.parentElement; p && p !== card; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible') clippedBefore = true
      }
      if (card && !clippedBefore && el.getBoundingClientRect().width > 0 && right > card.getBoundingClientRect().right + 1) {
        found.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')}: cut off at ${Math.round(right)}px`)
      }
    }
    return found
  })

  for (const { name, path, ready } of [
    { name: 'radar', path: './', ready: '.list-view tbody tr' },
    { name: 'technology details', path: `./details/${sample.id}`, ready: '.detail-page h1' },
    { name: 'changes', path: './changes', ready: '.changes-table' },
    { name: 'deprecated', path: './deprecated', ready: '.deprecated-table' },
    { name: 'about', path: './about', ready: '.about-page' },
    { name: 'privacy', path: './privacy', ready: '.privacy-page' }
  ]) {
    test(`fits the ${name} page into the screen width`, async ({ page }) => {
      await page.goto(path)
      await expect(page.locator(ready).first()).toBeVisible()
      await expect.poll(() => sidewaysOverflow(page)).toEqual([])
    })
  }

  test('shows every column of the list', async ({ page }) => {
    await page.goto('./')
    const row = page.locator('.list-view tbody tr', { has: page.getByRole('link', { name: sample.title, exact: true }) })
    for (const column of ['.num-col', '.col-title', '.col-quadrant', '.col-ring', '.col-trend', '.col-updated']) {
      await expect(row.locator(column)).toBeVisible()
    }
    await expect(row.locator('.col-quadrant')).toHaveText(sample.quadrant)
  })

  test('shows the tooltip of a tapped blip within the screen', async ({ page }) => {
    await page.goto('./')
    await expect(blips(page)).toHaveCount(onRadar.length)
    // the right-most blip: its tooltip has the least room to the right
    const boxes = await blips(page).evaluateAll((all) => all.map((b) => b.getBoundingClientRect().right))
    await blips(page).nth(boxes.indexOf(Math.max(...boxes))).tap({ force: true })
    const tooltip = page.locator('.blip-tooltip')
    await expect(tooltip).toBeVisible()
    await expect(page.locator('ui5-card-header[title-text="Selected technology"]')).toHaveAttribute('subtitle-text', (await tooltip.locator('.tooltip-title').textContent())!)
    await expect.poll(() => sidewaysOverflow(page)).toEqual([])
  })
})
