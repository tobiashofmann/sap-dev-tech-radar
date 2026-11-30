import { describe, expect, test } from 'vitest'
import { QUADRANTS, RINGS, blipPosition, ringBoundaryRadii } from '../src/radarLayout.ts'

const RADIUS = 300

describe('radarLayout.ts: ringBoundaryRadii()', () => {
  test('returns one growing radius per ring, the last one being the outer radius', () => {
    const radii = ringBoundaryRadii(RADIUS)
    expect(radii).toHaveLength(RINGS.length)
    expect(radii).toEqual([...radii].sort((a, b) => a - b))
    expect(radii.at(-1)).toBe(RADIUS)
  })
})

describe('radarLayout.ts: blipPosition()', () => {
  test('is stable for the same technology and differs between technologies', () => {
    const first = blipPosition('abapcloud', 'Frameworks', 'ADOPT', RADIUS)
    expect(blipPosition('abapcloud', 'Frameworks', 'ADOPT', RADIUS)).toEqual(first)
    expect(blipPosition('mdk', 'Frameworks', 'ADOPT', RADIUS)).not.toEqual(first)
  })

  test('places every blip inside its own quadrant and ring', () => {
    const outer = ringBoundaryRadii(RADIUS)
    for (const quadrant of QUADRANTS) {
      RINGS.forEach((ring, i) => {
        for (let n = 0; n < 25; n++) {
          const { x, y } = blipPosition(`tech-${n}`, quadrant.name, ring, RADIUS)!
          const distance = Math.hypot(x, y)
          expect(distance).toBeGreaterThan(i === 0 ? 0 : outer[i - 1]!)
          expect(distance).toBeLessThan(outer[i]!)
          const angle = Math.atan2(y, x) / Math.PI
          expect(angle).toBeGreaterThanOrEqual(quadrant.radial_min)
          expect(angle).toBeLessThanOrEqual(quadrant.radial_max)
        }
      })
    }
  })

  test('returns null for a DEPRECATED ring or an unknown quadrant', () => {
    expect(blipPosition('x', 'UI', 'DEPRECATED', RADIUS)).toBeNull()
    expect(blipPosition('x', 'Nowhere', 'USE', RADIUS)).toBeNull()
  })
})
