/**
 * Per-trend arrow glyph, same convention as the legacy site's trend arrows
 * (graph-up/arrow-right/graph-down).
 */
export const TREND_ARROWS: Record<string, string> = {
  positive: '↑',
  stable: '→',
  negative: '↓'
}

/**
 * Valid `[config].trend` values, in display order.
 */
export const TRENDS: string[] = ['positive', 'stable', 'negative']
