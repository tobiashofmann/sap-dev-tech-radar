<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick, type PropType } from 'vue'
import * as d3 from 'd3'
import { QUADRANTS, RINGS, blipPosition, ringBoundaryRadii } from '../radarLayout.ts'
import { RING_COLORS } from '../ringColors.ts'
import RingPill from './RingPill.vue'
import { sanitizeDescription, sanitizeHtml } from '../sanitize.ts'
import { TREND_ARROWS, TRENDS } from '../trendIcons.ts'
import { CONTRIBUTING_URL, NEW_ISSUE_URL, PROPOSAL_FORM_URL } from '../proposal.ts'
import type { Changes, Quadrant, RadarEntry, RadarRing, Ring } from '../../../types.d.ts'

type SortKey = 'number' | 'title' | 'quadrant' | 'ring' | 'lastChangedRelease'

/** Whether a scrollable side card has more content above/below. */
interface ScrollFade {
  up: boolean
  down: boolean
}

const props = defineProps({
  /** The viewed release's full entry list (the current draft's `radar/data.json`, or an archived release's `data.json` - same shape, see release-data.ts). */
  entries: { type: Array as PropType<RadarEntry[]>, required: true },
  /** The viewed release's changes-since-its-previous-release block ({previousRelease, items}), for the "About this radar" card's summary line. */
  changes: { type: Object as PropType<Changes>, required: true },
  /** The header search box's current value, used to filter both the radar and the list view. */
  searchQuery: { type: String, default: '' },
  /**
   * Bumped by the header's "List" tab on every click, including repeat
   * clicks while already on this page - see the watcher below.
   */
  jumpToList: { type: Number, default: 0 },
  /**
   * Set by the detail page's "Show on full radar" link (via App.vue) to
   * select that technology once we're back here.
   */
  preselectId: { type: String as PropType<string | null>, default: null }
})
const emit = defineEmits([
  /** Fired with a technology's id when it's opened (from the radar, list, or side card), to show its detail page. */
  'open-detail',
  /** Fired when the "Deprecated" tile is clicked, to show the deprecated-technologies page. */
  'open-deprecated'
])

// where the "List" tab scrolls to: the bar right above the table
const listBarRef = ref<HTMLElement | null>(null)
// the "Propose change" dialog above the list
const proposeOpen = ref(false)
watch(
  () => props.jumpToList,
  async (value) => {
    if (!value) return
    await nextTick()
    // ui5-card (Lit-based) finishes its own async layout after Vue's
    // nextTick, so on a fresh mount (coming from the detail page) the
    // page isn't at its full scroll height yet here - waitForLayout()
    // (defined below, hoisted) waits out that extra cycle, same fix as
    // layoutSideCards() uses elsewhere in this file.
    await waitForLayout()
    listBarRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  },
  // Clicking "List" from the detail page mounts RadarPage fresh with
  // jumpToList already at its bumped value (App.vue's v-if/v-else-if
  // swaps DetailPage out for RadarPage) - a plain (non-immediate) watch
  // never sees that as a "change" and silently skips the scroll. immediate
  // covers that case too; the `if (!value) return` guard above still
  // skips the harmless initial 0 on a normal page load.
  { immediate: true }
)
const quadrantFilter = ref<'All' | Quadrant>('All')
const ringFilter = ref<'All' | Ring>('All')
const trendFilter = ref('All')
const selectedId = ref<string | null>(null)
// Screen F (fullscreen radar): toggled by the button on the radar card
// (and left with Escape) - see the "Screen F: fullscreen radar" block
// further down for what changes while it's on.
const isFullscreen = ref(false)
// Screen G (radar hover): which blip is hovered, and the tooltip's pixel
// position within .radar-card-inner. Position is computed once per
// mouseenter from the blip's own coordinates (not tracked via mousemove),
// so the tooltip stays anchored "next to" the blip per design/DESIGN.md
// rather than following the cursor.
const hoveredId = ref<string | null>(null)
const tooltipPos = ref({ x: 0, y: 0 })

// Smartphone layout (same breakpoint as the CSS's max-width: 743px rules):
// the radar is only ~350px wide there, so blips get larger invisible tap
// targets, a tooltip of a blip in the right half opens to its left (it
// would stick out of the screen otherwise), and the side cards grow with
// their content instead of scrolling inside the page. Tablets and desktops
// never match it, so their behavior is unchanged.
const PHONE_QUERY = '(max-width: 743px)'
const phoneMedia = typeof window.matchMedia === 'function' ? window.matchMedia(PHONE_QUERY) : null
const isPhone = ref(phoneMedia?.matches ?? false)
function onPhoneMediaChange(e: MediaQueryListEvent) {
  isPhone.value = e.matches
}
phoneMedia?.addEventListener('change', onPhoneMediaChange)
onBeforeUnmount(() => phoneMedia?.removeEventListener('change', onPhoneMediaChange))
const tooltipFlipLeft = ref(false)

watch(
  () => props.preselectId,
  (id) => { if (id) selectedId.value = id },
  { immediate: true }
)

const activeEntries = computed(() => props.entries.filter((e) => e.ring !== 'DEPRECATED'))

const quadrantFiltered = computed(() =>
  quadrantFilter.value === 'All'
    ? activeEntries.value
    : activeEntries.value.filter((e) => e.quadrant === quadrantFilter.value)
)

const trendQuadrantFiltered = computed(() =>
  trendFilter.value === 'All'
    ? quadrantFiltered.value
    : quadrantFiltered.value.filter((e) => e.trend === trendFilter.value)
)

const ringFiltered = computed(() =>
  ringFilter.value === 'All'
    ? trendQuadrantFiltered.value
    : trendQuadrantFiltered.value.filter((e) => e.ring === ringFilter.value)
)

const visibleEntries = computed(() => {
  const q = props.searchQuery.trim().toLowerCase()
  return q ? ringFiltered.value.filter((e) => e.title.toLowerCase().includes(q)) : ringFiltered.value
})

const hoveredEntry = computed(() =>
  hoveredId.value ? visibleEntries.value.find((e) => e.id === hoveredId.value) ?? null : null
)

const tileCounts = computed(() => {
  const counts: Record<RadarRing, number> = { ADOPT: 0, USE: 0, HOLD: 0, STOP: 0 }
  // activeEntries already left out the DEPRECATED ones
  trendQuadrantFiltered.value.forEach((e) => { counts[e.ring as RadarRing]++ })
  return counts
})

// Deprecated technologies aren't on the radar at all (design/DESIGN.md rule
// 3) - no ring/trend concept applies, so this only respects the quadrant
// filter, not ring/trend. The "Total" tile counts every technology,
// deprecated included.
const deprecatedCount = computed(() => {
  const deprecated = props.entries.filter((e) => e.ring === 'DEPRECATED')
  return quadrantFilter.value === 'All'
    ? deprecated.length
    : deprecated.filter((e) => e.quadrant === quadrantFilter.value).length
})

const totalCount = computed(() => trendQuadrantFiltered.value.length + deprecatedCount.value)

const selectedEntry = computed(() =>
  selectedId.value ? props.entries.find((e) => e.id === selectedId.value) : null
)

const changeCounts = computed(() => {
  const counts = { new: 0, moved: 0, deprecated: 0 }
  props.changes.items.forEach((c) => { counts[c.type]++ })
  return counts
})

// --- sortable list ---
const sortKey = ref<SortKey>('number')
const sortAsc = ref(true)
function sortBy(key: SortKey) {
  if (sortKey.value === key) {
    sortAsc.value = !sortAsc.value
  } else {
    sortKey.value = key
    sortAsc.value = true
  }
}
// The value a row is sorted by for a given column. Rings sort in their
// radar order (ADOPT, USE, HOLD, STOP - RINGS' own order, center ->
// outside), not alphabetically, which would put HOLD and STOP before USE.
function sortValue(entry: RadarEntry, key: SortKey): string | number {
  if (key === 'number') {
    // every sorted entry is a visible one, so it has a number
    return blipNumbers.value[entry.id]!
  }
  if (key === 'ring') {
    return RINGS.indexOf(entry.ring as RadarRing)
  }
  return entry[key] ?? ''
}
// The search above the list narrows only the list, on top of the filters and
// the header search - the radar and the blip numbers stay as they are.
const listQuery = ref('')
function onListSearchInput(e: Event) {
  listQuery.value = (e.target as HTMLInputElement).value
}
const sortedEntries = computed(() => {
  const q = listQuery.value.trim().toLowerCase()
  const list = visibleEntries.value.filter((e) => e.title.toLowerCase().includes(q))
  list.sort((a, b) => {
    const av = sortValue(a, sortKey.value)
    const bv = sortValue(b, sortKey.value)
    return av < bv ? -1 : av > bv ? 1 : 0
  })
  return sortAsc.value ? list : list.reverse()
})

function selectEntry(id: string) {
  selectedId.value = id
}

function toggleRingFilter(ring: Ring) {
  ringFilter.value = ringFilter.value === ring ? 'All' : ring
}

function toggleTrendFilter(trend: string) {
  trendFilter.value = trendFilter.value === trend ? 'All' : trend
}

// --- numbered blips + per-quadrant legend lists --------------------------
// A blip shows a number instead of its name (names next to every blip
// are too cluttered in dense areas). The same number is the list view's
// first column and, in fullscreen (Screen F), the key into the
// per-quadrant legend lists rendered left/right of the radar.
// Numbers are unique across the whole radar, not per quadrant: they're
// assigned alphabetically by label over every currently visible entry
// (so they're predictable, but change when a filter/search changes what's
// visible), then grouped into the per-quadrant legend lists for display.
// A quadrant's list therefore isn't 1..N itself; it just shows whichever
// global numbers landed in that quadrant, in ascending order.
const blipNumbers = computed(() => {
  const sorted = visibleEntries.value.slice().sort((a, b) => a.label.localeCompare(b.label))
  const map: Record<string, number> = {}
  sorted.forEach((e, i) => { map[e.id] = i + 1 })
  return map
})

const quadrantLegends = computed(() => {
  const legends = {} as Record<Quadrant, Array<{ number: number; id: string; label: string }>>
  QUADRANTS.forEach((q) => {
    legends[q.name] = visibleEntries.value
      .filter((e) => e.quadrant === q.name)
      .map((e) => ({ number: blipNumbers.value[e.id]!, id: e.id, label: e.label }))
      .sort((a, b) => a.number - b.number)
  })
  return legends
})

// --- radar chart ---
const chart = ref<SVGSVGElement | null>(null)
const CHART_SIZE = 640
const OUTER_RADIUS = 300
// design/Tech Radar Recommendations.html mock's exact ring-band colors
const RING_BAND_GREY = '#f5f6f7'
const RING_BAND_WHITE = '#fff'

// Pixel position of a blip, relative to .radar-card-wrapper (the hover
// tooltip's positioned ancestor - a sibling of ui5-card, not a child of
// it, so the tooltip isn't clipped by the card's own corner-rounding
// overflow) - derived from the SVG's actual rendered size rather than
// assumed constants, so it stays correct however the chart is scaled
// (desktop/tablet/fullscreen).
function blipScreenPos(d: RadarEntry) {
  const pos = blipPosition(d.id, d.quadrant, d.ring, OUTER_RADIUS)
  if (!pos || !chart.value) {
    return { x: 0, y: 0 }
  }
  const wrapper = chart.value.closest('.radar-card-wrapper')
  if (!wrapper) {
    return { x: 0, y: 0 }
  }
  const svgRect = chart.value.getBoundingClientRect()
  const containerRect = wrapper.getBoundingClientRect()
  const scale = svgRect.width / CHART_SIZE
  const center = CHART_SIZE / 2
  return {
    x: svgRect.left - containerRect.left + (center + pos.x) * scale,
    y: svgRect.top - containerRect.top + (center + pos.y) * scale
  }
}

function showTooltip(d: RadarEntry) {
  hoveredId.value = d.id
  tooltipPos.value = blipScreenPos(d)
  const pos = blipPosition(d.id, d.quadrant, d.ring, OUTER_RADIUS)
  tooltipFlipLeft.value = isPhone.value && (pos?.x ?? 0) > 0
}

function hideTooltip(d: RadarEntry) {
  if (hoveredId.value === d.id) {
    hoveredId.value = null
  }
}

function renderChart() {
  const svg = d3.select(chart.value)
  svg.selectAll('*').remove()

  const center = CHART_SIZE / 2
  svg.attr('viewBox', `0 0 ${CHART_SIZE} ${CHART_SIZE}`)

  const g = svg.append('g').attr('transform', `translate(${center},${center})`)

  // Alternating ring-band fills (design mock: STOP/USE light grey,
  // HOLD/ADOPT white), drawn outside-in so each smaller circle simply
  // overpaints the inner part of the previous one - no donut paths needed.
  const boundaries = ringBoundaryRadii(OUTER_RADIUS)
  RINGS.forEach((ring, i) => {
    const idx = RINGS.length - 1 - i // outside-in: STOP(3), HOLD(2), USE(1), ADOPT(0)
    g.append('circle')
      .attr('r', boundaries[idx])
      .attr('fill', idx % 2 === 1 ? RING_BAND_GREY : RING_BAND_WHITE)
      .attr('stroke', '#d9d9d9')
  })

  // quadrant divider lines
  QUADRANTS.forEach((q) => {
    const angle = q.radial_min * Math.PI
    g.append('line')
      .attr('x1', 0).attr('y1', 0)
      .attr('x2', OUTER_RADIUS * Math.cos(angle))
      .attr('y2', OUTER_RADIUS * Math.sin(angle))
      .attr('stroke', '#e5e5e5')
  })

  // design mock A2: filtering by quadrant fades the other three quadrants
  // with a semi-transparent white overlay over their ring bands/divider
  // lines (drawn after those, before the ring/quadrant labels below so
  // those labels - and the blips, which quadrantFiltered already drops
  // entirely for other quadrants - stay unaffected/fully visible).
  if (quadrantFilter.value !== 'All') {
    QUADRANTS.forEach((q) => {
      if (q.name === quadrantFilter.value) return
      const mid = ((q.radial_min + q.radial_max) / 2) * Math.PI
      const signX = Math.sign(Math.cos(mid))
      const signY = Math.sign(Math.sin(mid))
      g.append('rect')
        .attr('x', signX < 0 ? -OUTER_RADIUS : 0)
        .attr('y', signY < 0 ? -OUTER_RADIUS : 0)
        .attr('width', OUTER_RADIUS)
        .attr('height', OUTER_RADIUS)
        .attr('fill', '#fff')
        .attr('opacity', 0.72)
        .style('pointer-events', 'none')
    })
  }

  // ring labels, colored per design/DESIGN.md rule 5, along the UI/Technology
  // boundary (straight up from center) at each ring's midpoint radius
  const innerBoundaries = [0, ...boundaries.slice(0, -1)]
  RINGS.forEach((ring, i) => {
    const rMid = (innerBoundaries[i] + boundaries[i]) / 2
    g.append('text')
      .attr('x', 0)
      .attr('y', -rMid)
      .attr('dy', '-4')
      .attr('text-anchor', 'middle')
      .style('font-size', '11px')
      .style('font-weight', '700')
      .style('letter-spacing', '0.03em')
      .style('fill', RING_COLORS[ring])
      .text(ring)
  })

  // quadrant labels in the small corner gaps between the circle and its own
  // bounding square (the circle fills the chart almost entirely - there's
  // no margin "outside" it to put labels in), per design/DESIGN.md rule 7
  // (UI top-left, Technology top-right, Frameworks bottom-right, Tools
  // bottom-left). Positioned exactly at (+-OUTER_RADIUS, +-OUTER_RADIUS) -
  // the circle's own bounding-square corner - with the anchor/baseline set
  // so the text grows inward from that corner, never past the tangent
  // lines at the circle's outermost points.
  QUADRANTS.forEach((q) => {
    const mid = ((q.radial_min + q.radial_max) / 2) * Math.PI
    const signX = Math.sign(Math.cos(mid))
    const signY = Math.sign(Math.sin(mid))
    const x = signX * OUTER_RADIUS
    const y = signY * OUTER_RADIUS
    g.append('text')
      .attr('x', x)
      .attr('y', y)
      .attr('text-anchor', signX < 0 ? 'start' : 'end')
      .attr('dominant-baseline', signY < 0 ? 'hanging' : 'auto')
      .style('font-size', '13px')
      .style('font-weight', '700')
      .style('fill', 'var(--sap-text-muted, #5b738b)')
      .text(q.name)
  })

  // Screen G: soft halo behind the hovered blip, drawn before (so
  // underneath) the blips themselves. Filtering the data to just the
  // hovered entry keeps this a no-op when nothing is hovered.
  g.selectAll<SVGCircleElement, RadarEntry>('circle.blip-halo')
    .data(visibleEntries.value.filter((d) => d.id === hoveredId.value), (d) => d.id)
    .join('circle')
    .attr('class', 'blip-halo')
    .attr('cx', (d) => blipPosition(d.id, d.quadrant, d.ring, OUTER_RADIUS)?.x ?? 0)
    .attr('cy', (d) => blipPosition(d.id, d.quadrant, d.ring, OUTER_RADIUS)?.y ?? 0)
    .attr('r', 18)
    .attr('fill', (d) => RING_COLORS[d.ring])
    .attr('opacity', 0.22)
    .style('pointer-events', 'none')

  // Phones only: a transparent, larger circle under each blip, so a
  // finger doesn't have to hit the ~4px-wide blip itself. Drawn before
  // the blips, so a tap right on a blip still goes to the blip.
  g.selectAll<SVGCircleElement, RadarEntry>('circle.blip-hit')
    .data(isPhone.value ? visibleEntries.value : [], (d) => d.id)
    .join('circle')
    .attr('class', 'blip-hit')
    .attr('cx', (d) => blipPosition(d.id, d.quadrant, d.ring, OUTER_RADIUS)?.x ?? 0)
    .attr('cy', (d) => blipPosition(d.id, d.quadrant, d.ring, OUTER_RADIUS)?.y ?? 0)
    .attr('r', 18)
    .attr('fill', 'transparent')
    .style('cursor', 'pointer')
    .on('click', (_, d) => selectEntry(d.id))
    .on('mouseenter', (_, d) => showTooltip(d))
    .on('mouseleave', (_, d) => hideTooltip(d))

  g.selectAll<SVGCircleElement, RadarEntry>('circle.blip')
    .data(visibleEntries.value, (d) => d.id)
    .join('circle')
    .attr('class', 'blip')
    .attr('cx', (d) => blipPosition(d.id, d.quadrant, d.ring, OUTER_RADIUS)?.x ?? 0)
    .attr('cy', (d) => blipPosition(d.id, d.quadrant, d.ring, OUTER_RADIUS)?.y ?? 0)
    .attr('r', (d) => (d.id === selectedId.value || d.id === hoveredId.value ? 11 : 8))
    .attr('fill', (d) => RING_COLORS[d.ring])
    .attr('stroke', (d) => {
      if (d.id === selectedId.value) return '#131e29'
      if (d.id === hoveredId.value) return '#fff'
      return 'none'
    })
    .attr('stroke-width', (d) => (d.id === hoveredId.value && d.id !== selectedId.value ? 2.5 : 2))
    .style('cursor', 'pointer')
    .on('click', (_, d) => selectEntry(d.id))
    .on('mouseenter', (_, d) => showTooltip(d))
    .on('mouseleave', (_, d) => hideTooltip(d))

  // Each blip's radar-wide number (see blipNumbers above), shown in
  // every mode, not just fullscreen - the same number is the list view's
  // first column.
  g.selectAll<SVGTextElement, RadarEntry>('text.blip-number')
    .data(visibleEntries.value, (d) => d.id)
    .join('text')
    .attr('class', 'blip-number')
    .attr('x', (d) => blipPosition(d.id, d.quadrant, d.ring, OUTER_RADIUS)?.x ?? 0)
    .attr('y', (d) => blipPosition(d.id, d.quadrant, d.ring, OUTER_RADIUS)?.y ?? 0)
    .attr('text-anchor', 'middle')
    .attr('dominant-baseline', 'central')
    .style('font-size', '9px')
    .style('font-weight', '700')
    .style('fill', '#fff')
    .style('pointer-events', 'none')
    .text((d) => blipNumbers.value[d.id]!)
  // --- end blip numbers --------------------------------------------------
}

onMounted(renderChart)
watch([visibleEntries, selectedId, isFullscreen, hoveredId, isPhone], renderChart)

// Fixed rule: the radar card's bottom edge lines up with the side cards
// column's bottom edge, and side-cards fills the rest of the row (up to
// the tiles/table width) instead of a fixed column.
//
// This can't be a live two-way binding: side-cards' height depends on its
// own width (text re-wraps), and its width depends on the radar's width
// (which depends on side-cards' height, for the square match) - watching
// side-cards and reacting on every resize chases that loop to a collapsed
// extreme (verified: side-cards -> 0, radar -> huge). Instead this
// measures once - side-cards' height at its CSS default width (see
// .radar-card's flex-basis below, a reasonable starting guess) - sets the
// radar's square size from that single reading, and stops. Not pixel-
// perfect if that first guess was off, but stable. Re-measures (same
// one-shot way) on real window resizes, debounced.
const sideCards = ref<HTMLElement | null>(null)
const radarSize = ref<number | null>(null)
let resizeTimer: ReturnType<typeof setTimeout> | undefined

function measureRadarSize() {
  if (sideCards.value) {
    radarSize.value = sideCards.value.getBoundingClientRect().height
  }
}

function onWindowResize() {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(measureRadarSize, 200)
}

onMounted(() => {
  requestAnimationFrame(measureRadarSize)
  window.addEventListener('resize', onWindowResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onWindowResize)
  clearTimeout(resizeTimer)
})

// Screen F: fullscreen radar. Tiles/filters/side-cards/list hide, the
// radar card breaks out of #app's max-width and centers at 70% of the
// actual viewport width (not the constrained content width), height
// following via the existing aspect-ratio: 1/1 - no JS sizing needed
// there. radarSize (the bottom-alignment measurement) is irrelevant while
// fullscreen, so skip it; re-measure once on exit in case the window was
// resized meanwhile.
const radarCardWrapperStyle = computed(() =>
  isFullscreen.value
    ? { width: '70vw' }
    : radarSize.value ? { width: radarSize.value + 'px' } : {}
)
const radarCardInnerStyle = computed(() =>
  isFullscreen.value || !radarSize.value
    ? {}
    : { width: radarSize.value + 'px', height: radarSize.value + 'px' }
)

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && isFullscreen.value) {
    isFullscreen.value = false
  }
}

watch(isFullscreen, (value) => {
  if (!value) {
    requestAnimationFrame(measureRadarSize)
  }
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})

// Selecting a technology swaps "About this radar" for "Selected technology",
// which can be much taller (a long description). Rule: the primary card
// (About/Selected) may grow up to 60% of the fixed side-cards height
// (radarSize) before it has to scroll internally; Rings-at-a-glance gets
// whatever's left (as little as ~40%), scrolling internally too if even
// that doesn't fit its own content. Measured in sequence (natural size,
// then capped, then the other card's budget from what's actually left) -
// one-directional, not a live two-way binding, so it can't loop.
// the ui5-card elements themselves (custom elements, so plain HTMLElements)
const primaryCard = ref<HTMLElement | null>(null)
const primaryBody = ref<HTMLElement | null>(null)
const glanceCard = ref<HTMLElement | null>(null)
const glanceBody = ref<HTMLElement | null>(null)
const primaryScroll = ref<ScrollFade>({ up: false, down: false })
const glanceScroll = ref<ScrollFade>({ up: false, down: false })
const GAP = 16

function checkScrollFade(el: HTMLElement | null, state: ScrollFade) {
  if (!el) return
  state.up = el.scrollTop > 1
  state.down = el.scrollTop + el.clientHeight < el.scrollHeight - 1
}

function capBodyHeight(cardEl: HTMLElement | null, bodyEl: HTMLElement | null, budget: number) {
  if (!cardEl || !bodyEl) return
  bodyEl.style.maxHeight = ''
  const natural = cardEl.getBoundingClientRect().height
  if (natural > budget) {
    const bodyNatural = bodyEl.getBoundingClientRect().height
    bodyEl.style.maxHeight = Math.max(0, bodyNatural - (natural - budget)) + 'px'
  }
}

// Vue's nextTick only waits for Vue's own DOM patch - ui5-card is a Lit-
// based web component with its own internal update cycle that can still be
// pending right after that (verified: measuring immediately after
// nextTick() read a stale, pre-layout height). A double rAF reliably waits
// out a full browser layout/paint cycle on top of it.
function waitForLayout() {
  return new Promise<DOMHighResTimeStamp>((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
}

async function layoutSideCards() {
  // selecting/deselecting a technology swaps which ui5-card primaryCard
  // points to (v-if/v-else) - wait for that DOM patch before measuring,
  // otherwise this runs against the about-to-be-replaced element.
  await nextTick()
  await waitForLayout()
  if (!radarSize.value || !primaryCard.value) {
    return
  }
  if (isPhone.value) {
    // stacked below the radar, the cards simply grow with their content
    for (const body of [primaryBody.value, glanceBody.value]) {
      if (body) body.style.maxHeight = ''
    }
    primaryScroll.value = { up: false, down: false }
    glanceScroll.value = { up: false, down: false }
    return
  }
  const total = radarSize.value

  capBodyHeight(primaryCard.value, primaryBody.value, total * 0.6)
  await waitForLayout()

  if (glanceCard.value) {
    const primaryActual = primaryCard.value.getBoundingClientRect().height
    capBodyHeight(glanceCard.value, glanceBody.value, Math.max(0, total - primaryActual - GAP))
    await waitForLayout()
  }

  checkScrollFade(primaryBody.value, primaryScroll.value)
  checkScrollFade(glanceBody.value, glanceScroll.value)
}

watch([selectedEntry, radarSize, isPhone], layoutSideCards)
</script>

<template>
  <div class="radar-page" :class="{ fullscreen: isFullscreen }">
    <div v-if="!isFullscreen" class="tiles">
      <ui5-card class="tile" :class="{ active: ringFilter === 'All' }" @click="ringFilter = 'All'">
        <div class="tile-body">
          <div class="tile-label">Total</div>
          <div class="tile-count">{{ totalCount }}</div>
        </div>
      </ui5-card>
      <ui5-card
        v-for="ring in RINGS"
        :key="ring"
        class="tile"
        :class="{ active: ringFilter === ring }"
        @click="toggleRingFilter(ring)"
      >
        <div class="tile-body">
          <div class="tile-label">{{ ring }}</div>
          <div class="tile-count" :style="{ color: RING_COLORS[ring] }">{{ tileCounts[ring] }}</div>
        </div>
      </ui5-card>
      <ui5-card class="tile" @click="emit('open-deprecated')">
        <div class="tile-body">
          <div class="tile-label">Deprecated</div>
          <div class="tile-count" :style="{ color: RING_COLORS.DEPRECATED }">{{ deprecatedCount }}</div>
        </div>
      </ui5-card>
    </div>

    <div v-if="!isFullscreen" class="filters">
      <div class="filter-group">
        <span class="filter-label">Quadrant:</span>
        <button class="chip" :class="{ on: quadrantFilter === 'All' }" @click="quadrantFilter = 'All'">All</button>
        <button
          v-for="q in QUADRANTS"
          :key="q.name"
          class="chip"
          :class="{ on: quadrantFilter === q.name }"
          @click="quadrantFilter = q.name"
        >{{ q.name }}</button>
      </div>
      <div class="filter-group">
        <span class="filter-label">Ring:</span>
        <button class="chip" :class="{ on: ringFilter === 'All' }" @click="ringFilter = 'All'">All</button>
        <button
          v-for="r in RINGS"
          :key="r"
          class="chip"
          :class="{ on: ringFilter === r }"
          @click="toggleRingFilter(r)"
        ><span class="dot" :style="{ background: RING_COLORS[r] }"></span>{{ r }}</button>
      </div>
      <div class="filter-group">
        <span class="filter-label">Trend:</span>
        <button class="chip" :class="{ on: trendFilter === 'All' }" @click="trendFilter = 'All'">All</button>
        <button
          v-for="t in TRENDS"
          :key="t"
          class="chip chip-icon"
          :class="{ on: trendFilter === t }"
          :title="t"
          :aria-label="t"
          @click="toggleTrendFilter(t)"
        >{{ TREND_ARROWS[t] }}</button>
      </div>
    </div>

    <div class="main-area">
      <div class="radar-card-wrapper" :style="radarCardWrapperStyle">
        <ui5-card class="radar-card">
          <div class="radar-card-inner" :style="radarCardInnerStyle">
            <svg ref="chart" class="radar-chart"></svg>
          </div>
        </ui5-card>

        <!-- sibling of ui5-card, not a child: ui5-card clips its own
             content to its rounded corners (shadow DOM overflow), which
             cut the tooltip off at the card edge instead of letting it
             float freely above the radar - same reasoning as the
             fullscreen-toggle button below. -->
        <div
          v-if="hoveredEntry"
          class="blip-tooltip"
          :class="{ 'flip-left': tooltipFlipLeft }"
          :style="{ left: tooltipPos.x + 'px', top: tooltipPos.y + 'px' }"
        >
          <div class="tooltip-title">{{ hoveredEntry.title }}</div>
          <div class="tooltip-meta">
            <RingPill :ring="hoveredEntry.ring" />
            <span class="tooltip-detail">{{ hoveredEntry.quadrant }}</span>
            <span class="tooltip-detail">{{ TREND_ARROWS[hoveredEntry.trend] }} {{ hoveredEntry.trend }}</span>
          </div>
        </div>

        <ui5-button
          class="fullscreen-toggle"
          :icon="isFullscreen ? 'exit-full-screen' : 'full-screen'"
          design="Transparent"
          :accessible-name="isFullscreen ? 'Exit fullscreen' : 'Fullscreen'"
          :tooltip="isFullscreen ? 'Exit fullscreen' : 'Fullscreen'"
          @click="isFullscreen = !isFullscreen"
        ></ui5-button>
      </div>

      <template v-if="isFullscreen">
        <div class="quadrant-legend legend-left">
          <div class="legend-block">
            <h4>UI</h4>
            <ol>
              <li v-for="item in quadrantLegends.UI" :key="item.id" :class="{ selected: item.id === selectedId }" @click="selectEntry(item.id)">
                <span class="num">{{ item.number }}</span>{{ item.label }}
              </li>
            </ol>
          </div>
          <div class="legend-block">
            <h4>Tools</h4>
            <ol>
              <li v-for="item in quadrantLegends.Tools" :key="item.id" :class="{ selected: item.id === selectedId }" @click="selectEntry(item.id)">
                <span class="num">{{ item.number }}</span>{{ item.label }}
              </li>
            </ol>
          </div>
        </div>
        <div class="quadrant-legend legend-right">
          <div class="legend-block">
            <h4>Technology</h4>
            <ol>
              <li v-for="item in quadrantLegends.Technology" :key="item.id" :class="{ selected: item.id === selectedId }" @click="selectEntry(item.id)">
                <span class="num">{{ item.number }}</span>{{ item.label }}
              </li>
            </ol>
          </div>
          <div class="legend-block">
            <h4>Frameworks</h4>
            <ol>
              <li v-for="item in quadrantLegends.Frameworks" :key="item.id" :class="{ selected: item.id === selectedId }" @click="selectEntry(item.id)">
                <span class="num">{{ item.number }}</span>{{ item.label }}
              </li>
            </ol>
          </div>
        </div>
      </template>

      <div v-if="!isFullscreen" class="side-cards" ref="sideCards">
        <ui5-card v-if="!selectedEntry" ref="primaryCard">
          <ui5-card-header slot="header" title-text="About this radar"></ui5-card-header>
          <div
            class="card-body scroll-fade"
            ref="primaryBody"
            :class="{ 'fade-top': primaryScroll.up, 'fade-bottom': primaryScroll.down }"
            @scroll="checkScrollFade(primaryBody, primaryScroll)"
          >
            <p>The SAP Development Tech Radar gives guidance on which technologies to use when
              building SAP applications. Every technology sits in one quadrant and one ring.</p>
            <p>Select a blip or a filter to see details here.</p>
            <p v-if="changes.previousRelease">
              Changes since {{ changes.previousRelease }}:
              &#10022; {{ changeCounts.new }} new &middot;
              &rarr; {{ changeCounts.moved }} moved to next ring &middot;
              &#8856; {{ changeCounts.deprecated }} deprecated
            </p>
          </div>
        </ui5-card>

        <ui5-card v-else ref="primaryCard">
          <ui5-card-header slot="header" title-text="Selected technology" :subtitle-text="selectedEntry.title"></ui5-card-header>
          <div
            class="card-body scroll-fade"
            ref="primaryBody"
            :class="{ 'fade-top': primaryScroll.up, 'fade-bottom': primaryScroll.down }"
            @scroll="checkScrollFade(primaryBody, primaryScroll)"
          >
            <p v-html="sanitizeDescription(selectedEntry.description)"></p>
            <p>Ring: <b>{{ selectedEntry.ring }}</b> &middot; Quadrant: <b>{{ selectedEntry.quadrant }}</b>
              &middot; Trend: <b>{{ TREND_ARROWS[selectedEntry.trend] }} {{ selectedEntry.trend }}</b></p>
            <p>Reason: <span v-html="sanitizeHtml(selectedEntry.reason)"></span></p>
            <ui5-button @click="emit('open-detail', selectedEntry.id)">Open detail page &rarr;</ui5-button>
          </div>
        </ui5-card>

        <ui5-card ref="glanceCard">
          <ui5-card-header slot="header" title-text="Rings at a glance"></ui5-card-header>
          <div
            class="card-body scroll-fade"
            ref="glanceBody"
            :class="{ 'fade-top': glanceScroll.up, 'fade-bottom': glanceScroll.down }"
            @scroll="checkScrollFade(glanceBody, glanceScroll)"
          >
            <div class="rings-glance">
              <div class="row">
                <RingPill ring="ADOPT" />
                <div class="row-text"><b>Assess now</b><span>New, stabilizing</span></div>
              </div>
              <div class="row">
                <RingPill ring="USE" />
                <div class="row-text"><b>Recommended for new projects</b><span>Supported, stable, with roadmap</span></div>
              </div>
              <div class="row">
                <RingPill ring="HOLD" />
                <div class="row-text"><b>Only if no alternative</b><span>Don't start new projects with it</span></div>
              </div>
              <div class="row">
                <RingPill ring="STOP" />
                <div class="row-text"><b>Migrate away</b><span>Obsolete or EOL defined</span></div>
              </div>
              <div class="row">
                <RingPill ring="DEPRECATED" />
                <div class="row-text"><b>Outdated, legacy only</b><span>Removed from radar</span></div>
              </div>
            </div>
          </div>
        </ui5-card>
      </div>
    </div>

    <div v-if="!isFullscreen" ref="listBarRef" class="list-bar">
      <ui5-input
        class="list-search"
        type="Search"
        placeholder="Search technology..."
        accessible-name="Search the list"
        show-clear-icon
        :value="listQuery"
        @input="onListSearchInput"
      ></ui5-input>
      <ui5-button class="propose-button" icon="add" design="Transparent" @click="proposeOpen = true">Propose change</ui5-button>
    </div>

    <ui5-dialog
      class="propose-dialog"
      accessible-name="Propose a change"
      header-text="Propose a change"
      :open="proposeOpen"
      @close="proposeOpen = false"
    >
      <div class="propose-body">
        <p>Everyone can propose a new technology or a change to an existing one. Proposals are
          collected, checked and voted on before a release.</p>

        <h3>Submit via GitHub</h3>
        <p class="propose-muted">Needs a GitHub account. Describe the technology or the change and why.</p>
        <p><b>Before you submit anything</b>, read the
          <a :href="CONTRIBUTING_URL" target="_blank" rel="noopener">contribution guide (CONTRIBUTING.md) &#8599;</a>.
          It explains the template, the file naming and the required information.</p>
        <div class="propose-links">
          <a :href="NEW_ISSUE_URL" target="_blank" rel="noopener">Open a new GitHub issue &#8599;</a>
        </div>

        <template v-if="PROPOSAL_FORM_URL">
          <h3>Submit via form</h3>
          <p class="propose-muted">A short Microsoft Office form, easy to use. The technology name and your
            name are required; all other information about the technology is optional.</p>
          <div class="propose-links">
            <a :href="PROPOSAL_FORM_URL" target="_blank" rel="noopener">Suggest a change or a new technology &#8599;</a>
          </div>
        </template>
      </div>
      <div slot="footer">
        <ui5-button @click="proposeOpen = false">Close</ui5-button>
      </div>
    </ui5-dialog>

    <div v-if="!isFullscreen" class="table-wrap">
      <table class="list-view">
        <thead>
          <tr>
            <th class="num-col" @click="sortBy('number')">#</th>
            <th @click="sortBy('title')">Technology</th>
            <th @click="sortBy('quadrant')">Quadrant</th>
            <th @click="sortBy('ring')">Ring</th>
            <th class="col-trend">Trend</th>
            <th @click="sortBy('lastChangedRelease')">Updated</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="e in sortedEntries"
            :key="e.id"
            :class="{ selected: e.id === selectedId }"
            @click="selectEntry(e.id)"
          >
            <td class="num-col">{{ blipNumbers[e.id] }}</td>
            <td class="col-title"><a href="#" @click.prevent="emit('open-detail', e.id)">{{ e.title }}</a></td>
            <td class="col-quadrant">{{ e.quadrant }}</td>
            <td class="col-ring"><RingPill :ring="e.ring" /></td>
            <td class="col-trend">{{ TREND_ARROWS[e.trend] }} {{ e.trend }}</td>
            <td class="col-updated">{{ e.lastChangedRelease ?? 'current' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.radar-page { padding: 1rem 1.5rem 2rem; }
.tiles { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem; }
.tiles ui5-card.tile { flex: 1 1 0; min-width: 108px; cursor: pointer; }
.tiles ui5-card.tile.active { outline: 2px solid var(--sap-adopt, #0064d9); }
.tile-body { padding: 0.9rem 1.1rem; }
.tile-label { font-size: 0.8rem; font-weight: 700; letter-spacing: 0.03em; color: var(--sap-text-muted, #5b738b); margin-bottom: 0.3rem; }
.tile-count { font-size: 1.6rem; font-weight: 700; }

.filters { display: flex; flex-direction: row; flex-wrap: wrap; align-items: center; gap: 0.5rem 2.5rem; margin-bottom: 1rem; }
.filter-group { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
.filter-label { font-size: 0.85rem; color: var(--sap-text-muted, #5b738b); margin-right: 0.3rem; }
.chip {
  border: 1px solid var(--sap-border, #d9d9d9);
  background: #fff;
  border-radius: 999px;
  padding: 0.3rem 0.8rem;
  font: inherit;
  font-size: 0.8rem;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
.chip.on {
  background: #e5f0fc;
  border-color: var(--sap-adopt, #0064d9);
  color: var(--sap-adopt, #0064d9);
  font-weight: 600;
}
.chip .dot { width: 0.5rem; height: 0.5rem; border-radius: 50%; display: inline-block; }
.chip-icon { padding: 0.3rem 0.6rem; font-size: 0.9rem; line-height: 1; }

.main-area { display: flex; gap: 1.5rem; align-items: flex-start; }

/* Screen F: break .main-area out of #app's max-width: 1280px so the
   radar can center on the full viewport width, not just the constrained
   content column. */
.radar-page.fullscreen .main-area {
  width: 100vw;
  position: relative;
  left: 50%;
  margin-left: -50vw;
  justify-content: center;
}

/* Screen F: per-quadrant legend lists in the margins left/right of the
   centered (70vw) radar - UI/Tools on the left (matching their top-left/
   bottom-left blip positions), Technology/Frameworks on the right. */
.quadrant-legend {
  position: absolute;
  top: 1rem;
  bottom: 1rem;
  width: 15vw;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 1rem;
  font-size: 0.8rem;
}
.quadrant-legend.legend-left { left: 0; padding: 0 2.5rem 0 1rem; }
.quadrant-legend.legend-right { right: 0; padding: 0 1rem 0 2.5rem; }
.legend-block { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
.legend-block h4 {
  margin: 0 0 0.4rem;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--sap-text-muted, #5b738b);
}
.legend-block ol {
  flex: 1 1 auto;
  min-height: 0;
  list-style: none;
  margin: 0;
  padding: 0;
  overflow-y: auto;
}
.legend-block li {
  padding: 0.1rem 0.3rem;
  margin: 0 -0.3rem;
  border-radius: 0.25rem;
  cursor: pointer;
}
.legend-block li:hover { color: var(--sap-adopt, #0064d9); }
.legend-block li.selected {
  background: #eef4fb;
  color: var(--sap-adopt, #0064d9);
  font-weight: 700;
}
.legend-block li.selected .num { color: var(--sap-adopt, #0064d9); }
.legend-block .num {
  display: inline-block;
  width: 1.6em;
  font-weight: 700;
  color: var(--sap-text-muted, #5b738b);
}
.radar-card-wrapper { position: relative; flex: 0 0 auto; width: 600px; }
/* ui5-card puts its content in an inline-block busy indicator; the line box
   around it adds a few px of descender space below the radar, so the
   card ends lower than the side cards. line-height is inherited into the
   shadow DOM, so zeroing it removes the gap. */
.radar-card { display: block; width: 100%; line-height: 0; }
.fullscreen-toggle {
  position: absolute;
  top: -14px;
  right: -14px;
  z-index: 2;
  border-radius: 50%;
  background: var(--sap-tile-bg, #fff);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
}
.radar-card-inner { position: relative; padding: 1rem; aspect-ratio: 1 / 1; line-height: normal; }

.blip-tooltip {
  position: absolute;
  transform: translate(14px, -50%);
  z-index: 20;
  background: #fff;
  border-radius: 0.5rem;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
  padding: 0.6rem 0.75rem;
  min-width: 160px;
  pointer-events: none;
}
.tooltip-title { font-weight: 700; margin-bottom: 0.4rem; }
.tooltip-meta { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.tooltip-detail { font-size: 0.8rem; color: var(--sap-text-muted, #5b738b); }
.radar-chart { width: 100%; height: 100%; display: block; }
.side-cards { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1rem; }
.card-body { padding: 0.75rem 1rem 1rem; }

/* scrollable card bodies (side-cards is a fixed height once a technology
   is selected - see layoutSideCards): no visible scrollbar, instead a
   gray-to-transparent fade at whichever edge(s) still have more content,
   using sticky pseudo-elements so no extra wrapper markup is needed. */
.scroll-fade {
  overflow-y: auto;
  scrollbar-width: none;
}
.scroll-fade::-webkit-scrollbar { display: none; }
.scroll-fade::before,
.scroll-fade::after {
  content: '';
  display: block;
  position: sticky;
  left: 0;
  right: 0;
  height: 28px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s;
}
.scroll-fade::before {
  top: 0;
  margin-bottom: -28px;
  background: linear-gradient(to bottom, var(--sap-tile-bg, #fff), transparent);
}
.scroll-fade::after {
  bottom: 0;
  margin-top: -28px;
  background: linear-gradient(to top, var(--sap-tile-bg, #fff), transparent);
}
.scroll-fade.fade-top::before { opacity: 1; }
.scroll-fade.fade-bottom::after { opacity: 1; }
.rings-glance { display: grid; grid-template-columns: auto 1fr; column-gap: 0.75rem; row-gap: 0.9rem; font-size: 0.85rem; }
.rings-glance .row { display: contents; }
.rings-glance :deep(.ring-pill) { justify-self: start; align-self: start; }
.rings-glance .row-text { display: flex; flex-direction: column; gap: 0.2rem; }
.rings-glance .row-text span { color: var(--sap-text-muted, #5b738b); }
.table-wrap { overflow-x: auto; }
.list-bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem; margin-top: 1.5rem; }
.list-search { width: 15rem; }
.propose-dialog { width: 560px; max-width: 95vw; }
.propose-body { padding: 0.5rem 0.5rem 0; }
.propose-body h3 { margin: 1.25rem 0 0.25rem; font-size: 1rem; }
.propose-muted { color: var(--sap-text-muted, #5b738b); margin: 0 0 0.5rem; }
.propose-links { display: flex; flex-direction: column; gap: 0.4rem; }
.list-view { width: 100%; min-width: 640px; margin-top: 0.5rem; border-collapse: collapse; }
.list-view th { text-align: left; cursor: pointer; border-bottom: 1px solid var(--sap-border, #ccc); padding: 0.5rem 0.4rem; font-size: 0.8rem; color: var(--sap-text-muted, #5b738b); text-transform: uppercase; letter-spacing: 0.02em; }
.list-view td { padding: 0.5rem 0.4rem; border-bottom: 1px solid #f0f0f0; }
.list-view .num-col { width: 2rem; color: var(--sap-text-muted, #5b738b); }
.list-view td.num-col { cursor: default; }
.list-view tr { cursor: pointer; }
.list-view tr.selected { background: #eef4fb; }

/* Tablet (iPad 10" portrait ~810-834px, landscape ~1080-1194px) and
   anything narrower than the mock's fixed 1280px desktop frame: stack the
   radar and side cards instead of forcing them side by side. */
@media (max-width: 1100px) {
  .main-area { flex-direction: column; }
  .radar-card-wrapper { flex: 0 0 auto; width: 100% !important; }
  .radar-card-inner { width: 100% !important; height: auto !important; }
  .side-cards { flex: 0 0 auto; width: 100%; }
  .side-cards ui5-card { width: 100%; }
}

/* Smartphones: everything fits the screen width - three compact tiles per
   row, list rows as small cards instead of a table that scrolls sideways,
   and in fullscreen the quadrant lists below the radar instead of in
   ~50px-wide margins next to it. */
@media (max-width: 743px) {
  .radar-page { padding: 0.75rem 1rem 1.5rem; }
  .tiles { gap: 0.5rem; }
  .tiles ui5-card.tile { flex: 1 1 calc(33.333% - 0.5rem); min-width: 0; }
  .tile-body { padding: 0.5rem 0.6rem; }
  .tile-label { font-size: 0.7rem; letter-spacing: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 0.1rem; }
  .tile-count { font-size: 1.3rem; }
  .filters { gap: 0.5rem; }
  .filter-label { min-width: 4.25rem; }
  .chip { padding: 0.35rem 0.75rem; }
  .main-area { gap: 1rem; }
  .fullscreen-toggle { top: -10px; right: -10px; }
  .radar-card-inner { padding: 0.5rem; }
  .blip-tooltip { min-width: 0; width: max-content; max-width: 60vw; }
  .blip-tooltip.flip-left { transform: translate(calc(-100% - 14px), -50%); }
  .list-bar { margin-top: 1rem; }
  .list-search { flex: 1 1 auto; width: auto; min-width: 0; }
  .propose-dialog { width: calc(100vw - 1rem); max-width: calc(100vw - 1rem); }

  /* list: the header row becomes a row of sort buttons (Trend can't be
     sorted, so it's left out there - its value is still in every row),
     each row a card: number | title, ring | quadrant, trend, updated */
  .list-view, .list-view thead, .list-view tbody { display: block; min-width: 0; }
  .list-view thead tr { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; padding-bottom: 0.5rem; }
  .list-view thead tr::before { content: "Sort by:"; font-size: 0.8rem; color: var(--sap-text-muted, #5b738b); }
  .list-view th {
    border: 1px solid var(--sap-border, #d9d9d9);
    border-radius: 999px;
    padding: 0.2rem 0.6rem;
    background: #fff;
    width: auto;
    font-size: 0.7rem;
  }
  .list-view th.col-trend { display: none; }
  .list-view tbody tr {
    display: grid;
    grid-template-columns: 2rem auto auto minmax(0, 1fr) auto;
    gap: 0.25rem 0.75rem;
    align-items: center;
    padding: 0.6rem 0;
    border-bottom: 1px solid #f0f0f0;
  }
  .list-view td { padding: 0; border-bottom: none; }
  .list-view td.num-col { grid-column: 1; grid-row: 1 / span 2; align-self: start; width: auto; }
  .list-view .col-title { grid-column: 2 / 5; grid-row: 1; overflow-wrap: anywhere; }
  .list-view .col-ring { grid-column: 5; grid-row: 1; justify-self: end; }
  .list-view .col-quadrant,
  .list-view .col-trend,
  .list-view .col-updated { grid-row: 2; font-size: 0.8rem; color: var(--sap-text-muted, #5b738b); white-space: nowrap; }
  .list-view .col-quadrant { grid-column: 2; }
  .list-view .col-trend { grid-column: 3; }
  .list-view .col-updated { grid-column: 4 / 6; }
  .list-view .col-updated { white-space: normal; }
  .list-view .col-updated::before { content: "Updated "; }

  /* fullscreen: radar across the full width, quadrant lists below it */
  .radar-page.fullscreen { padding-top: 1rem; }
  .radar-page.fullscreen .main-area { align-items: stretch; padding: 0 1rem; }
  .radar-page.fullscreen .radar-card-wrapper { width: 100% !important; }
  .quadrant-legend {
    position: static;
    width: 100%;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }
  .quadrant-legend.legend-left,
  .quadrant-legend.legend-right { padding: 0; }
  .legend-block ol { overflow-y: visible; }
}
</style>

<docs>
The main radar view (A1-A3/F/G from design/DESIGN.md): the D3-rendered
radar chart itself, the quadrant/ring summary tiles, a selected blip's
side card, and a sortable/filterable list view - all driven by the same
`entries`/`searchQuery` props. The search above the list narrows the list only.
</docs>
