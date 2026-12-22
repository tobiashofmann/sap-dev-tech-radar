<script setup lang="ts">
import { ref, computed, type PropType } from 'vue'
import RingPill from './RingPill.vue'
import { sanitizeHtml } from '../sanitize.ts'
import type { ChangeItem, Changes, ChangeType, RadarEntry, Ring } from '../../../types.d.ts'

const props = defineProps({
  /** The viewed release's entries (the "now" side of every comparison). */
  entries: { type: Array as PropType<RadarEntry[]>, required: true },
  /** Precomputed vs the immediately preceding release: {previousRelease, items}. */
  changes: { type: Object as PropType<Changes>, required: true },
  /** The viewed release's own date/version label. */
  releaseDate: { type: String, required: true },
  /** The header search box's current value, used to filter the changes table too. */
  searchQuery: { type: String, default: '' },
  /** Version strings, newest first - populates the "compare with" dropdown. */
  pastReleases: { type: Array as PropType<string[]>, required: true },
  /** 'current' or a version string - whichever release is on screen. */
  viewingVersion: { type: String, required: true },
  /** (version) => entries array | null (null = not fetched yet). */
  releaseEntries: { type: Function as PropType<(version: string) => RadarEntry[] | null>, required: true },
  /** (version) => Promise<void> - fetches and caches a past release's data.json, via App.vue. */
  fetchPastRelease: { type: Function as PropType<(version: string) => Promise<void>>, required: true }
})
const emit = defineEmits([
  /** Fired with a technology's id when its row is clicked, to open its detail page. */
  'open-detail'
])

const QUADRANTS = ['UI', 'Technology', 'Tools', 'Frameworks']
const RING_ORDER: Record<Ring, number> = { ADOPT: 0, USE: 1, HOLD: 2, STOP: 3, DEPRECATED: 4 }
const TYPE_LABEL: Record<ChangeType, string> = { new: '✦ New', moved: '→ Next ring', deprecated: '⊘ Deprecated' }

const changeFilter = ref<'All' | ChangeType>('All')
const quadrantFilter = ref('All')
const compareWith = ref(props.changes.previousRelease)
const compareLoading = ref(false)
// set when the picked "Compare with" release could not be fetched - shown
// instead of the table, which would otherwise just look like "no changes"
const compareError = ref<string | null>(null)

// "Compare with" (design/DESIGN.md screen D): any other release than the
// one currently on screen - 'current' (the live draft) if that isn't
// already what's showing, plus every archived release except itself.
const compareOptions = computed(() => {
  const options: string[] = []
  if (props.viewingVersion !== 'current') {
    options.push('current')
  }
  props.pastReleases.forEach((v) => {
    if (v !== props.viewingVersion) {
      options.push(v)
    }
  })
  return options
})

async function onCompareChange(e: Event) {
  const version = (e.target as HTMLInputElement).value
  compareWith.value = version
  compareError.value = null
  if (version && !props.releaseEntries(version)) {
    compareLoading.value = true
    try {
      await props.fetchPastRelease(version)
    } catch (err) {
      // only report it if this is still the selected release - a slower,
      // failed request for a release the user has already moved on from
      // must not put an error over the newer selection
      if (compareWith.value === version) {
        compareError.value = `Could not load release ${releaseLabel(version)} for comparison: ${(err as Error).message}`
      }
    } finally {
      compareLoading.value = false
    }
  }
}

function classify(currentRing: Ring, previousRing: Ring | null): ChangeType {
  if (previousRing === null) {
    return 'new'
  }
  return currentRing === 'DEPRECATED' ? 'deprecated' : 'moved'
}

// True if release `a` is chronologically before release `b`. 'current'
// (the live draft) is always the newest, after every real past release;
// two real releases sort correctly as plain strings ("2025-12" < "2026-06").
function isBefore(a: string, b: string | null): boolean {
  if (a === b) {
    return false
  }
  if (a === 'current') {
    return false
  }
  if (b === 'current') {
    return true
  }
  return a < b!
}

// Whether the currently viewed release is the earlier side of the
// comparison (the normal case: "Compare with" picks something from the
// past) or the later side (the user picked a release that comes *after*
// what's being viewed - looking forward instead of back).
const viewingIsEarlier = computed(() => isBefore(props.viewingVersion, compareWith.value))

// When comparing against the release's own natural predecessor, the
// precomputed `changes` prop already has this (and is cheaper to reuse);
// for any other "Compare with" choice, diff the two releases' entries
// client-side, same classification rules release-data.ts's
// computeChanges() uses server-side - but direction-aware: always treats
// whichever release is chronologically earlier as "previous" and the
// later one as "now", and always iterates the *later* release's entries
// (not just whichever is being viewed), so a technology that's new in a
// future "Compare with" release is never silently skipped, and ring
// changes never end up labeled backwards.
const items = computed((): ChangeItem[] => {
  if (compareWith.value === props.changes.previousRelease) {
    return props.changes.items
  }
  const compareEntries = props.releaseEntries(compareWith.value!)
  if (!compareEntries) {
    return []
  }

  const earlierEntries = viewingIsEarlier.value ? props.entries : compareEntries
  const laterEntries = viewingIsEarlier.value ? compareEntries : props.entries

  const earlierById: Record<string, RadarEntry> = {}
  earlierEntries.forEach((e) => { earlierById[e.id] = e })

  const diffed: ChangeItem[] = []
  laterEntries.forEach((e) => {
    const prev = earlierById[e.id]
    const previousRing = prev ? prev.ring : null
    if (previousRing === e.ring) {
      return
    }
    diffed.push({
      id: e.id,
      title: e.title,
      quadrant: e.quadrant,
      type: classify(e.ring, previousRing),
      previousRing,
      currentRing: e.ring,
      reason: e.reason
    })
  })
  diffed.sort((a, b) => RING_ORDER[a.currentRing] - RING_ORDER[b.currentRing])
  return diffed
})

function releaseLabel(version: string | null) {
  return version === 'current' ? 'current (draft)' : version
}

const counts = computed(() => {
  const c = { new: 0, moved: 0, deprecated: 0 }
  items.value.forEach((i) => { c[i.type]++ })
  return c
})

const filteredItems = computed(() => {
  let list = items.value
  if (changeFilter.value !== 'All') {
    list = list.filter((i) => i.type === changeFilter.value)
  }
  if (quadrantFilter.value !== 'All') {
    list = list.filter((i) => i.quadrant === quadrantFilter.value)
  }
  const q = props.searchQuery.trim().toLowerCase()
  return q ? list.filter((i) => i.title.toLowerCase().includes(q)) : list
})
</script>

<template>
  <div class="changes-page">
    <h1>
      Changes
      <template v-if="compareWith">
        <template v-if="viewingIsEarlier"> up to {{ releaseLabel(compareWith) }}</template>
        <template v-else> since {{ releaseLabel(compareWith) }}</template>
      </template>
    </h1>
    <p class="intro">
      <template v-if="compareWith && viewingIsEarlier">Technologies that get added, move on to the next ring or get deprecated between release {{ releaseDate }} and {{ releaseLabel(compareWith) }}.</template>
      <template v-else>Technologies that were added, moved on to the next ring or deprecated in release {{ releaseDate }}.</template>
      Rings only progress in one direction: Adopt &rarr; Use &rarr; Hold &rarr; Stop &rarr; Deprecated.</p>

    <div class="tiles">
      <ui5-card class="tile">
        <div class="tile-body">
          <div class="tile-label">&rarr; Next ring</div>
          <div class="tile-count" style="color: #131e29">{{ counts.moved }}</div>
        </div>
      </ui5-card>
      <ui5-card class="tile">
        <div class="tile-body">
          <div class="tile-label">&#8856; Deprecated</div>
          <div class="tile-count" style="color: #556b82">{{ counts.deprecated }}</div>
        </div>
      </ui5-card>
      <ui5-card class="tile">
        <div class="tile-body">
          <div class="tile-label">&#10022; New</div>
          <div class="tile-count" style="color: #0064d9">{{ counts.new }}</div>
        </div>
      </ui5-card>
    </div>

    <div class="filters">
      <div class="filter-group">
        <span class="filter-label">Change:</span>
        <button class="chip" :class="{ on: changeFilter === 'All' }" @click="changeFilter = 'All'">All</button>
        <button class="chip" :class="{ on: changeFilter === 'new' }" @click="changeFilter = 'new'">New</button>
        <button class="chip" :class="{ on: changeFilter === 'moved' }" @click="changeFilter = 'moved'">Next ring</button>
        <button class="chip" :class="{ on: changeFilter === 'deprecated' }" @click="changeFilter = 'deprecated'">Deprecated</button>
      </div>
      <div class="filter-group">
        <span class="filter-label">Quadrant:</span>
        <button class="chip" :class="{ on: quadrantFilter === 'All' }" @click="quadrantFilter = 'All'">All</button>
        <button
          v-for="q in QUADRANTS"
          :key="q"
          class="chip"
          :class="{ on: quadrantFilter === q }"
          @click="quadrantFilter = q"
        >{{ q }}</button>
      </div>
      <ui5-select class="compare-select" :disabled="!compareOptions.length" @change="onCompareChange">
        <ui5-option
          v-for="v in compareOptions"
          :key="v"
          :value="v"
          :selected="v === compareWith"
        >Compare with: {{ v === 'current' ? 'current (draft)' : v }}</ui5-option>
      </ui5-select>
    </div>

    <p v-if="compareLoading" class="loading-note">Loading comparison release&hellip;</p>
    <p v-else-if="compareError" class="error-note" role="alert">{{ compareError }}</p>

    <ui5-card v-else>
      <div class="card-body">
        <table class="changes-table">
          <thead>
            <tr>
              <th>Technology</th>
              <th>Quadrant</th>
              <th>Change</th>
              <th>Ring: previous &rarr; now</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="i in filteredItems" :key="i.id" @click="emit('open-detail', i.id)">
              <td class="col-title"><a href="#" @click.prevent="emit('open-detail', i.id)">{{ i.title }}</a></td>
              <td class="col-quadrant">{{ i.quadrant }}</td>
              <td class="col-change"><span class="change-type" :class="i.type">{{ TYPE_LABEL[i.type] }}</span></td>
              <td class="col-ring">
                <span class="ring-cell">
                  <RingPill v-if="i.previousRing" :ring="i.previousRing" />
                  <span v-else class="lab">&ndash;</span>
                  <span class="arrow">&rarr;</span>
                  <RingPill :ring="i.currentRing" />
                </span>
              </td>
              <!-- v-html, not {{ }}: reason may contain <br> line breaks (see sanitize.ts) -->
              <td class="col-reason" v-html="sanitizeHtml(i.reason)"></td>
            </tr>
            <tr v-if="!filteredItems.length">
              <td colspan="5" class="empty">No changes match these filters.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </ui5-card>
  </div>
</template>

<style scoped>
.changes-page { padding: 1.5rem; max-width: 1280px; margin: 0 auto; }
h1 { font-size: 1.5rem; margin: 0 0 0.4rem; }
.intro { color: var(--sap-text-muted, #5b738b); margin: 0 0 1.25rem; }

.tiles { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem; }
.tiles ui5-card.tile { flex: 1 1 0; min-width: 160px; }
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
.compare-select { width: 13rem; margin-left: auto; }
.loading-note { color: var(--sap-text-muted, #5b738b); padding: 1rem 0; }
.error-note { color: #d20a0a; padding: 1rem 0; }

.card-body { padding: 0.5rem 1.5rem 1.5rem; }
.changes-table { width: 100%; border-collapse: collapse; }
.changes-table th {
  text-align: left;
  padding: 0.5rem 0.4rem;
  border-bottom: 1px solid var(--sap-border, #e4e7eb);
  font-size: 0.8rem;
  color: var(--sap-text-muted, #5b738b);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}
.changes-table td { padding: 0.5rem 0.4rem; border-bottom: 1px solid #f0f0f0; vertical-align: middle; }
.changes-table tbody tr { cursor: pointer; }
.changes-table .empty { text-align: center; color: var(--sap-text-muted, #5b738b); cursor: default; padding: 1.5rem 0; }

.change-type { font-weight: 700; white-space: nowrap; }
.change-type.new { color: var(--sap-adopt, #0064d9); }
.change-type.moved { color: #131e29; }
.change-type.deprecated { color: var(--sap-text-muted, #5b738b); }

.ring-cell { display: flex; align-items: center; gap: 0.4rem; white-space: nowrap; }
.ring-cell .lab { color: var(--sap-text-muted, #5b738b); }
.ring-cell .arrow { color: var(--sap-text-muted, #5b738b); }

/* Smartphones: every table row becomes a small card - title and change
   type on top, quadrant and ring move below, the reason across the full
   width - so all five columns stay visible without scrolling sideways.
   The headers are hidden; each value explains itself in this layout. */
@media (max-width: 743px) {
  .changes-page { padding: 1rem; }
  .tiles { gap: 0.5rem; }
  .tiles ui5-card.tile { min-width: 0; }
  .tile-body { padding: 0.5rem 0.6rem; }
  /* one line, so the three counts stay level ("⊘ Deprecated" wrapped) */
  .tile-label { font-size: 0.7rem; letter-spacing: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 0.1rem; }
  .tile-count { font-size: 1.3rem; }
  .filters { gap: 0.5rem; }
  .compare-select { width: 100%; margin-left: 0; }
  .card-body { padding: 0.25rem 1rem 0.5rem; }
  .changes-table thead { display: none; }
  .changes-table, .changes-table tbody { display: block; }
  .changes-table tbody tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      "title change"
      "quadrant ring"
      "reason reason";
    gap: 0.3rem 0.75rem;
    padding: 0.75rem 0;
    border-bottom: 1px solid #f0f0f0;
  }
  .changes-table tbody tr:last-child { border-bottom: none; }
  .changes-table td { padding: 0; border-bottom: none; }
  .changes-table .col-title { grid-area: title; font-weight: 600; overflow-wrap: anywhere; }
  .changes-table .col-change { grid-area: change; justify-self: end; }
  .changes-table .col-quadrant { grid-area: quadrant; color: var(--sap-text-muted, #5b738b); font-size: 0.85rem; }
  .changes-table .col-ring { grid-area: ring; justify-self: end; }
  .changes-table .col-reason { grid-area: reason; color: var(--sap-text-muted, #5b738b); font-size: 0.85rem; overflow-wrap: anywhere; }
  .changes-table .empty { grid-column: 1 / -1; }
}

/* the narrowest phones (320px): just enough room for "⊘ Deprecated" */
@media (max-width: 359px) {
  .tiles { gap: 0.4rem; }
  .tile-body { padding: 0.5rem 0.4rem; }
}
</style>

<docs>
The Changes page (new / moved-to-next-ring / deprecated entries since the
previous release), with a dropdown to compare the viewed release against
any earlier one instead of just the immediately preceding release.
</docs>
