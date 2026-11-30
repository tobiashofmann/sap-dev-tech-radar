import type { Quadrant, RadarRing } from '../../types.d.ts'

export interface QuadrantSector {
  name: Quadrant
  radial_min: number
  radial_max: number
}

export interface Point {
  x: number
  y: number
}

/**
 * Quadrant corners per design/DESIGN.md rule 7: UI top-left, Technology
 * top-right, Tools bottom-left, Frameworks bottom-right. radial_min/max are
 * multiples of PI (atan2 convention, SVG y-down).
 */
export const QUADRANTS: QuadrantSector[] = [
  { name: 'UI', radial_min: -1, radial_max: -0.5 },
  { name: 'Technology', radial_min: -0.5, radial_max: 0 },
  { name: 'Frameworks', radial_min: 0, radial_max: 0.5 },
  { name: 'Tools', radial_min: 0.5, radial_max: 1 }
]

/**
 * Ring names, center -> outside, per design/DESIGN.md rule 7.
 */
export const RINGS: RadarRing[] = ['ADOPT', 'USE', 'HOLD', 'STOP']

// ring boundaries as a fraction of the chart's outer radius
const RING_BOUNDS = [0, 0.3, 0.55, 0.78, 1]

/**
 * A 32-bit FNV-1a hash of a string, used to seed blipPosition()'s PRNG so
 * a given id always lands at the same position.
 * @param str
 * @returns unsigned 32-bit hash
 */
function hashSeed(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * A seeded pseudo-random number generator (mulberry32) - deterministic for
 * a given seed, unlike Math.random(), so blipPosition() is stable across
 * re-renders.
 * @param seed
 * @returns a function that returns the next random float in [0, 1)
 */
function mulberry32(seed: number): () => number {
  let a = seed
  return function () {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A stable (seeded by id) position for a blip within its quadrant/ring
 * sector, so it doesn't jump around on re-render or when filters change.
 * @param id
 * @param quadrantName one of QUADRANTS' names
 * @param ringName one of RINGS
 * @param maxRadius pixels, the chart's outer ring radius
 * @returns null for an unknown quadrant or a ring that isn't on the radar
 */
export function blipPosition(id: string, quadrantName: string, ringName: string, maxRadius: number): Point | null {
  const quadrant = QUADRANTS.find((q) => q.name === quadrantName)
  const ringIdx = RINGS.indexOf(ringName as RadarRing)
  if (!quadrant || ringIdx === -1) {
    return null
  }

  const rand = mulberry32(hashSeed(id))
  const angle = (quadrant.radial_min + rand() * (quadrant.radial_max - quadrant.radial_min)) * Math.PI
  const rMin = RING_BOUNDS[ringIdx] * maxRadius
  const rMax = RING_BOUNDS[ringIdx + 1] * maxRadius
  const padding = (rMax - rMin) * 0.15
  const r = rMin + padding + rand() * (rMax - rMin - 2 * padding)

  return { x: r * Math.cos(angle), y: r * Math.sin(angle) }
}

/**
 * The pixel radius of each ring boundary (ADOPT/USE/HOLD/STOP's outer
 * edges), for drawing the radar's ring circles.
 * @param maxRadius pixels, the chart's outer ring radius
 * @returns one radius per ring in RINGS, innermost first
 */
export function ringBoundaryRadii(maxRadius: number): number[] {
  return RING_BOUNDS.slice(1).map((f) => f * maxRadius)
}
