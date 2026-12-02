import type { Ring } from '../../types.d.ts'

/**
 * Per-ring color, per design/DESIGN.md rule 5 - keep these in one place,
 * same values drive blips, chips, pills and tiles everywhere.
 */
export const RING_COLORS: Record<Ring, string> = {
  ADOPT: '#0064d9',
  USE: '#256f3a',
  HOLD: '#f0ab00',
  STOP: '#d20a0a',
  DEPRECATED: '#556b82'
}
