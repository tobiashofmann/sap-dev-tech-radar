<script setup lang="ts">
import { computed, type PropType } from 'vue'
import RingPill from './RingPill.vue'
import { sanitizeDescription, sanitizeHtml } from '../sanitize.ts'
import { TREND_ARROWS } from '../trendIcons.ts'
import { QUADRANTS, RINGS, blipPosition, ringBoundaryRadii, type Point } from '../radarLayout.ts'
import { RING_COLORS } from '../ringColors.ts'
import type { Quadrant, RadarEntry, Ring } from '../../../types.d.ts'

/** One pill of the ring history timeline; release null = not yet released. */
interface TimelineEntry {
  release: string | null
  ring: Ring
  isNow: boolean
}

/** Another technology of the same quadrant on the position excerpt. */
interface OtherBlip extends Point {
  id: string
}

const props = defineProps({
  /** The technology being shown (release-data.ts's enriched shape: page data, ring, releaseHistory, related, ...). */
  entry: { type: Object as PropType<RadarEntry>, required: true },
  /** The full current entry list, for resolving `related` ids to their own detail pages. */
  allEntries: { type: Array as PropType<RadarEntry[]>, required: true }
})
const emit = defineEmits([
  /** Fired when the "Radar" breadcrumb link is clicked, to return to the radar view. */
  'back',
  /** Fired with a technology's id - either from the related-technologies list or the release-history table - to open that detail page instead. */
  'open-detail',
  /** Fired with this entry's id when "Show on full radar" is clicked, so the radar page preselects it. */
  'show-on-radar'
])

// most recent ring transition: the ring right before it, and the release
// it happened in (null = happened in the current, not-yet-released draft)
const lastChange = computed(() => {
  const sequence: Array<{ release: string | null; ring: Ring }> =
    [...props.entry.releaseHistory, { release: null, ring: props.entry.ring }]
  let previousRing: Ring | null = null
  let release: string | null = null
  for (let i = 1; i < sequence.length; i++) {
    if (sequence[i].ring !== sequence[i - 1].ring) {
      previousRing = sequence[i - 1].ring
      release = sequence[i].release
    }
  }
  return { previousRing, release }
})

const voteLink = computed(() =>
  props.entry.links.find((l) => l.name === 'Ring proposal & vote')
)

// shown separately under "What to do" above - excluded here to avoid
// listing it twice
const referenceLinks = computed(() =>
  props.entry.links.filter((l) => l.name !== 'Ring proposal & vote')
)

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

// Ring history timeline (design/DESIGN.md screen B), capped to the last 5
// positions. If the ring hasn't changed since its most recent release, that
// release entry itself is marked "now" rather than appending a separate,
// dateless "current" entry - so a stable technology just shows its real
// release history with the last pill tagged "now".
const MAX_TIMELINE_ENTRIES = 5
const timelineEntries = computed((): TimelineEntry[] => {
  const history = props.entry.releaseHistory
  const lastHistoryRing = history.length ? history[history.length - 1].ring : null
  const entries =
    lastHistoryRing === props.entry.ring
      ? history.map((h, i) => ({ release: h.release, ring: h.ring, isNow: i === history.length - 1 }))
      : [...history.map((h) => ({ release: h.release, ring: h.ring, isNow: false })), { release: null, ring: props.entry.ring, isNow: true }]
  return entries.slice(-MAX_TIMELINE_ENTRIES)
})

// `hex` is undefined for a ring RING_COLORS doesn't know (the build
// rejects those for current definitions, but an archived release is
// rendered as it was published) - fall back to no tint instead of
// throwing and taking the whole detail page down with it.
function hexToRgba(hex: string | undefined, alpha: number): string {
  if (!hex) {
    return 'transparent'
  }
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

function ringChipStyle(ring: Ring) {
  const color = RING_COLORS[ring]
  return { color, borderColor: color, background: hexToRgba(color, 0.12) }
}

// "What to do" card is tinted in the technology's own ring color (design
// mock: light green fill + green border for a USE entry), not a fixed
// info-blue - the ring itself IS the recommendation's color coding.
// ui5-card paints its own white background inside shadow DOM, so a plain
// inline background/border on the host is invisible - these go through
// as CSS custom properties instead, read by the ::part(root) rule below
// (the only way to reach the shadow background from outside).
const whatToDoStyle = computed(() => {
  const color = RING_COLORS[props.entry.ring]
  return { '--what-to-do-bg': hexToRgba(color, 0.08), '--what-to-do-border': color }
})

// --- "Position on radar": a quadrant excerpt (design/DESIGN.md screen B) --
// Reuses the same quadrant angle ranges and ring boundaries the full radar
// (RadarPage.vue) draws with, just cropped to this technology's own
// quadrant and zoomed into whichever box corner that quadrant occupies on
// the full radar (design/DESIGN.md rule 7: UI top-left, Technology
// top-right, Tools bottom-left, Frameworks bottom-right).
const BOX = 200
const MAX_R = 190
// same mock colors as the main radar (RadarPage.vue) - STOP/USE light
// grey, HOLD/ADOPT white
const RING_BAND_GREY = '#f5f6f7'
const RING_BAND_WHITE = '#fff'
const QUADRANT_ORIGIN: Record<Quadrant, Point> = {
  UI: { x: BOX, y: BOX },
  Technology: { x: 0, y: BOX },
  Frameworks: { x: 0, y: 0 },
  Tools: { x: BOX, y: 0 }
}

const positionOnRadar = computed(() => {
  const quadrant = QUADRANTS.find((q) => q.name === props.entry.quadrant)
  const origin = QUADRANT_ORIGIN[props.entry.quadrant]
  const ownPos = blipPosition(props.entry.id, props.entry.quadrant, props.entry.ring, MAX_R)
  if (!quadrant || !origin || !ownPos) {
    return null
  }

  const angleMin = quadrant.radial_min * Math.PI
  const angleMax = quadrant.radial_max * Math.PI
  const point = (angle: number, r: number): Point => ({ x: origin.x + r * Math.cos(angle), y: origin.y + r * Math.sin(angle) })

  // Alternating ring-band fills (design mock: STOP/USE light grey, HOLD/
  // ADOPT white), one full wedge per ring drawn outside-in so each
  // smaller wedge overpaints the inner part of the previous one - same
  // technique as the main radar's concentric circles, just cropped to
  // this quadrant's angle range.
  const boundaries = ringBoundaryRadii(MAX_R)
  const ringWedges = RINGS.map((ring, i) => {
    const idx = RINGS.length - 1 - i // outside-in: STOP(3), HOLD(2), USE(1), ADOPT(0)
    const r = boundaries[idx]
    const a = point(angleMin, r)
    const b = point(angleMax, r)
    return {
      path: `M ${origin.x} ${origin.y} L ${a.x} ${a.y} A ${r} ${r} 0 0 1 ${b.x} ${b.y} Z`,
      fill: idx % 2 === 1 ? RING_BAND_GREY : RING_BAND_WHITE
    }
  })

  const otherBlips = props.allEntries
    .filter((e) => e.quadrant === props.entry.quadrant && e.ring !== 'DEPRECATED' && e.id !== props.entry.id)
    .map((e) => {
      const pos = blipPosition(e.id, e.quadrant, e.ring, MAX_R)
      return pos ? { id: e.id, x: origin.x + pos.x, y: origin.y + pos.y } : null
    })
    .filter((blip): blip is OtherBlip => Boolean(blip))

  return {
    ringWedges,
    otherBlips,
    own: { x: origin.x + ownPos.x, y: origin.y + ownPos.y, color: RING_COLORS[props.entry.ring] }
  }
})
</script>

<template>
  <div class="detail-page">
    <nav class="breadcrumb">
      <a href="#" @click.prevent="emit('back')">Radar</a> &rsaquo;
      {{ entry.quadrant }} &rsaquo; {{ entry.title }}
    </nav>

    <ui5-card class="header-card">
      <div class="card-body">
        <div class="header-top">
          <div class="header-text">
            <h1>{{ entry.title }}</h1>
            <p class="description" v-html="sanitizeDescription(entry.description)"></p>
          </div>
          <div class="meta-row">
            <RingPill :ring="entry.ring" />
            <span class="tag">{{ entry.quadrant }}</span>
            <span class="tag">{{ TREND_ARROWS[entry.trend] }} {{ entry.trend }}</span>
          </div>
        </div>
        <hr class="header-divider" />
        <p v-if="lastChange.previousRing" class="meta-line">
          Previous ring: <b>{{ lastChange.previousRing }}</b> &middot;
          Last change: <b>{{ lastChange.release ?? 'current (not yet released)' }}</b>
        </p>
        <p class="meta-line">Support: {{ entry.support }}</p>
      </div>
    </ui5-card>

    <div class="detail-layout">
      <div class="detail-main">
        <ui5-card class="what-to-do-card" :style="whatToDoStyle">
          <ui5-card-header slot="header" title-text="What to do"></ui5-card-header>
          <div class="card-body">
            <!-- v-html, not {{ }}: reason/recommendation may contain <br> line breaks (see sanitize.ts) -->
            <p class="recommendation" v-html="sanitizeHtml(entry.recommendation)"></p>
            <p v-if="entry.reason !== entry.recommendation || voteLink" class="meta-line">
              <template v-if="entry.reason !== entry.recommendation">Reason: <span v-html="sanitizeHtml(entry.reason)"></span></template>
              <a v-if="voteLink" :href="voteLink.url" target="_blank" rel="noopener">View ring proposal &amp; vote</a>
            </p>
          </div>
        </ui5-card>

        <ui5-card>
          <ui5-card-header slot="header" title-text="Ring history"></ui5-card-header>
          <div class="card-body">
            <div class="ring-timeline">
              <template v-for="(item, i) in timelineEntries" :key="item.release ?? 'now'">
                <div v-if="i > 0" class="timeline-connector" aria-hidden="true"></div>
                <div class="timeline-item" :class="{ now: item.isNow }">
                  <span class="ring-chip" :style="ringChipStyle(item.ring)">
                    {{ item.ring }}<template v-if="item.isNow"> &middot; now</template>
                  </span>
                  <span class="release">{{ item.release ?? 'now' }}</span>
                </div>
              </template>
            </div>
          </div>
        </ui5-card>

        <ui5-card v-if="referenceLinks.length">
          <ui5-card-header slot="header" title-text="References"></ui5-card-header>
          <div class="card-body">
            <div class="reference-grid">
              <a
                v-for="l in referenceLinks"
                :key="l.name"
                :href="l.url"
                target="_blank"
                rel="noopener"
                class="reference-chip"
              >
                <span class="reference-text"><b>{{ l.name }}</b> <span class="reference-host">{{ hostnameOf(l.url) }}</span></span>
                <span class="reference-arrow" aria-hidden="true">&#8599;</span>
              </a>
            </div>
          </div>
        </ui5-card>
      </div>

      <div class="detail-side">
        <ui5-card v-if="positionOnRadar">
          <ui5-card-header slot="header" title-text="Position on radar" :subtitle-text="entry.quadrant"></ui5-card-header>
          <div class="card-body">
            <svg viewBox="0 0 200 200" class="position-svg">
              <path
                v-for="(wedge, i) in positionOnRadar.ringWedges"
                :key="i"
                :d="wedge.path"
                :fill="wedge.fill"
                stroke="#d9d9d9"
              ></path>
              <circle v-for="b in positionOnRadar.otherBlips" :key="b.id" :cx="b.x" :cy="b.y" r="3" fill="#c3c9cf"></circle>
              <circle
                :cx="positionOnRadar.own.x"
                :cy="positionOnRadar.own.y"
                r="7"
                :fill="positionOnRadar.own.color"
                stroke="#131e29"
                stroke-width="2"
              ></circle>
            </svg>
            <a href="#" class="show-on-radar" @click.prevent="emit('show-on-radar', entry.id)">Show on full radar &rarr;</a>
          </div>
        </ui5-card>

        <ui5-card v-if="entry.related.length">
          <ui5-card-header slot="header" title-text="Related technologies"></ui5-card-header>
          <div class="card-body">
            <table>
              <thead><tr><th>Technology</th><th>Quadrant</th><th>Ring</th></tr></thead>
              <tbody>
                <tr v-for="r in entry.related" :key="r.id">
                  <td><a href="#" @click.prevent="emit('open-detail', r.id)">{{ r.title }}</a></td>
                  <td>{{ r.quadrant }}</td>
                  <td><RingPill :ring="r.ring" /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </ui5-card>
      </div>
    </div>
  </div>
</template>

<style scoped>
.detail-page { padding: 1.5rem; max-width: 1280px; margin: 0 auto; }
.breadcrumb { margin-bottom: 1rem; font-size: 0.85rem; color: var(--sap-text-muted, #5b738b); }

.header-card { margin-bottom: 1.5rem; }
.what-to-do-card::part(root) {
  background: var(--what-to-do-bg) !important;
  border: 1px solid var(--what-to-do-border) !important;
}
.what-to-do-card ui5-card-header::part(root) {
  border-bottom: 1px solid var(--what-to-do-border) !important;
}
.what-to-do-card .card-body { padding-top: 0.5rem; }
.detail-layout { display: flex; align-items: flex-start; gap: 1.5rem; }
.detail-main { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 1.5rem; }
.detail-side { flex: 0 0 320px; display: flex; flex-direction: column; gap: 1.5rem; }

.card-body { padding: 1rem 1.25rem 1.25rem; }
.header-card .card-body { padding-top: 1.25rem; }
.description { color: var(--sap-text, #1a2733); }
.meta-line { color: var(--sap-text-muted, #5b738b); font-size: 0.9rem; }
.recommendation { font-weight: 600; font-size: 1.05rem; }

.header-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 1.5rem; margin-bottom: 0.75rem; }
.header-divider { border: none; border-top: 1px solid var(--sap-border, #e4e7eb); margin: 0.75rem 0; }
.header-text { flex: 1 1 auto; min-width: 0; }
.meta-row { display: flex; align-items: center; gap: 0.5rem; flex: 0 0 auto; flex-wrap: wrap; justify-content: flex-end; }
.tag {
  display: inline-block;
  padding: 0.1rem 0.6rem;
  border: 1px solid var(--sap-border, #d9d9d9);
  border-radius: 0.75rem;
  font-size: 0.8rem;
  color: var(--sap-text-muted, #5b738b);
}

.ring-timeline { display: flex; align-items: flex-start; flex-wrap: wrap; row-gap: 1rem; }
.timeline-item { flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; gap: 0.4rem; }
.timeline-item .release { font-size: 0.85rem; color: var(--sap-text-muted, #5b738b); }
.timeline-connector { flex: 1 1 2rem; min-width: 1.5rem; height: 1px; background: var(--sap-text-muted, #5b738b); margin: 0.65rem 0.5rem 0; }
.ring-chip {
  display: inline-block;
  padding: 0.15rem 0.7rem;
  border: 1px solid;
  border-radius: 0.75rem;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  white-space: nowrap;
}
.timeline-item.now .ring-chip { box-shadow: 0 0 0 3px rgba(0, 100, 217, 0.15); border-color: var(--sap-adopt, #0064d9); }

/* minmax(0, ...), not plain 1fr: a long link name is cut off with its
   ellipsis instead of widening its column - and with it the card or the
   whole page - past the screen */
.reference-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem; }
.reference-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  height: 2.75rem;
  padding: 0 0.9rem;
  border: 1px solid var(--sap-border, #d9d9d9);
  border-radius: 0.5rem;
  background: #fff;
  color: var(--sap-text, #1a2733);
  text-decoration: none;
}
.reference-chip:hover { border-color: var(--sap-adopt, #0064d9); }
.reference-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reference-host { color: var(--sap-text-muted, #5b738b); font-weight: 400; margin-left: 0.3rem; font-size: 0.85rem; }
.reference-arrow { flex: 0 0 auto; color: var(--sap-text-muted, #5b738b); }

table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 0.4rem 0.3rem; border-bottom: 1px solid #f0f0f0; }

.position-svg { width: 100%; height: auto; display: block; }
.show-on-radar { display: inline-block; margin-top: 0.75rem; font-size: 0.9rem; }

@media (max-width: 900px) {
  .detail-layout { flex-direction: column; }
  .detail-side { flex: 1 1 auto; width: 100%; }
}

@media (max-width: 640px) {
  .reference-grid { grid-template-columns: minmax(0, 1fr); }
}

/* Smartphones: the ring/quadrant/trend tags go below the title instead
   of next to it - side by side they squeezed the title and description
   into a one-word-wide column. */
@media (max-width: 743px) {
  .detail-page { padding: 1rem; }
  .header-card { margin-bottom: 1rem; }
  .detail-layout, .detail-main, .detail-side { gap: 1rem; }
  .header-top { flex-direction: column; gap: 0.75rem; }
  .meta-row { justify-content: flex-start; }
  .card-body { padding: 0.75rem 1rem 1rem; }
  .breadcrumb, .header-text h1, .description { overflow-wrap: anywhere; }
}
</style>

<docs>
A technology's detail page: description, reason/recommendation, support,
reference links, related technologies, its position on a mini radar, and
its full ring-per-release history.
</docs>
