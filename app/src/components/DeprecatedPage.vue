<script setup lang="ts">
import { computed, type PropType } from 'vue'
import RingPill from './RingPill.vue'
import type { RadarEntry } from '../../../types.d.ts'

const props = defineProps({
  /** The current draft's full entry list - filtered down to DEPRECATED ones below. */
  entries: { type: Array as PropType<RadarEntry[]>, required: true }
})
const emit = defineEmits([
  /** Fired when the "Radar" breadcrumb link is clicked, to return to the radar view. */
  'back',
  /** Fired with a technology's id when its row is clicked, to open its detail page. */
  'open-detail'
])

const deprecatedEntries = computed(() =>
  props.entries
    .filter((e) => e.ring === 'DEPRECATED')
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title))
)
</script>

<template>
  <div class="deprecated-page">
    <nav class="breadcrumb">
      <a href="#" @click.prevent="emit('back')">Radar</a> &rsaquo; Deprecated
    </nav>

    <h1>Deprecated Technologies</h1>
    <p class="intro">This page lists all technologies that have been marked as deprecated in the SAP Development Tech Radar.</p>

    <ui5-card>
      <ui5-card-header slot="header" :title-text="`${deprecatedEntries.length} technologies`"></ui5-card-header>
      <div class="card-body">
        <table class="deprecated-table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Quadrant</th>
              <th>Ring</th>
              <th>Deprecated since</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="e in deprecatedEntries" :key="e.id" @click="emit('open-detail', e.id)">
              <td class="col-title"><a href="#" @click.prevent="emit('open-detail', e.id)">{{ e.title }}</a></td>
              <td class="col-quadrant">{{ e.quadrant }}</td>
              <td class="col-ring"><RingPill ring="DEPRECATED" /></td>
              <td class="col-since">{{ e.since }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </ui5-card>
  </div>
</template>

<style scoped>
.deprecated-page { padding: 1.5rem; max-width: 900px; margin: 0 auto; }
.breadcrumb { margin-bottom: 1rem; font-size: 0.85rem; color: var(--sap-text-muted, #5b738b); }
h1 { font-size: 1.5rem; margin: 0 0 0.4rem; }
.intro { color: var(--sap-text-muted, #5b738b); margin: 0 0 1.25rem; }

.card-body { padding: 0.5rem 1.5rem 1.5rem; }
.deprecated-table { width: 100%; border-collapse: collapse; }
.deprecated-table th {
  text-align: left;
  padding: 0.5rem 0.4rem;
  border-bottom: 1px solid var(--sap-border, #e4e7eb);
  font-size: 0.8rem;
  color: var(--sap-text-muted, #5b738b);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}
.deprecated-table td { padding: 0.5rem 0.4rem; border-bottom: 1px solid #f0f0f0; }
.deprecated-table tr { cursor: pointer; }

/* Smartphones: each row becomes a small card (title and ring on top,
   quadrant and "since" below) instead of four columns wider than the
   screen - nothing is left out. */
@media (max-width: 743px) {
  .deprecated-page { padding: 1rem; }
  .card-body { padding: 0.25rem 1rem 0.5rem; }
  .deprecated-table thead { display: none; }
  .deprecated-table, .deprecated-table tbody { display: block; }
  .deprecated-table tbody tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      "title ring"
      "quadrant since";
    gap: 0.3rem 0.75rem;
    padding: 0.75rem 0;
    border-bottom: 1px solid #f0f0f0;
  }
  .deprecated-table tbody tr:last-child { border-bottom: none; }
  .deprecated-table td { padding: 0; border-bottom: none; }
  .deprecated-table .col-title { grid-area: title; font-weight: 600; overflow-wrap: anywhere; }
  .deprecated-table .col-ring { grid-area: ring; justify-self: end; }
  .deprecated-table .col-quadrant { grid-area: quadrant; color: var(--sap-text-muted, #5b738b); font-size: 0.85rem; }
  .deprecated-table .col-since { grid-area: since; justify-self: end; color: var(--sap-text-muted, #5b738b); font-size: 0.85rem; }
  .deprecated-table .col-since::before { content: "Deprecated since "; }
}
</style>

<docs>
Lists every DEPRECATED entry (title, quadrant, deprecated-since date),
reached from the radar page's "Deprecated" tile.
</docs>
