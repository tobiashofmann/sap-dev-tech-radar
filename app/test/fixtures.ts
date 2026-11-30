import type { ChangeItem, RadarEntry, ReleaseData } from '../../types.d.ts'

/**
 * A technology as it appears in data.json.
 * @param overrides fields that matter to the test at hand
 */
export function radarEntry(overrides: Partial<RadarEntry> & Pick<RadarEntry, 'id'>): RadarEntry {
  return {
    title: `Title ${overrides.id}`,
    label: overrides.id,
    description: 'Description',
    reason: 'Reason',
    recommendation: 'Reason',
    support: 'Supported',
    quadrant: 'UI',
    ring: 'USE',
    trend: 'stable',
    links: [],
    related: [],
    releaseHistory: [],
    lastChangedRelease: null,
    ...overrides
  }
}

export function changeItem(overrides: Partial<ChangeItem> & Pick<ChangeItem, 'id'>): ChangeItem {
  return {
    title: `Title ${overrides.id}`,
    quadrant: 'UI',
    type: 'new',
    previousRing: null,
    currentRing: 'ADOPT',
    reason: 'Reason',
    ...overrides
  }
}

export function releaseData(entries: RadarEntry[], date = '2026-12-draft'): ReleaseData {
  return { date, entries, changes: { previousRelease: '2026-06', items: [] } }
}
