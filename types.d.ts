/*!
 * shared data types
 * Copyright(c) 2026 Tobias Hofmann
 * Apache Licensed
 *
 * The shape of a definitions/**\/*.toml file and of the radar/data.json
 * the conversion pipeline writes from it. Shared by the pipeline
 * (release-data.ts writes it), the Vue app (app/ reads it) and the MCP
 * server (mcp/ reads it), so all sides are checked against one definition.
 *
 * Types only, as a declaration file: mcp/ compiles with its own rootDir and
 * may not include a .ts file from outside it. Import it with `import type`.
 * Declaration files are skipped by skipLibCheck, so tsconfig.types.json
 * checks this one as part of `npm run typecheck`.
 */

export type Ring = 'ADOPT' | 'USE' | 'HOLD' | 'STOP' | 'DEPRECATED';

/** The rings shown on the radar itself - DEPRECATED has its own page. */
export type RadarRing = Exclude<Ring, 'DEPRECATED'>;

export type Quadrant = 'Tools' | 'Frameworks' | 'UI' | 'Technology';

export type ChangeType = 'new' | 'moved' | 'deprecated';

/** A parsed definitions/<quadrant>/<tech>.toml file, see template/info.toml. */
export interface Definition {
  page: {
    title: string;
    description: string;
    reason: string;
    recommendation?: string;
    support: string;
  };
  links?: Record<string, string>;
  config: {
    label: string;
    ring: Ring;
    quadrant: Quadrant;
    active: boolean;
    moved: number;
    /** "positive", "stable" or "negative" - not enforced by the pipeline. */
    trend: string;
    related?: string[];
    /** Only for ring DEPRECATED, "YYYY-06" or "YYYY-12". */
    since?: string;
  };
}

/** What `related` ids are resolved against. */
export interface EntrySummary {
  title: string;
  quadrant: Quadrant;
  ring: Ring;
}

export interface Related extends EntrySummary {
  id: string;
}

export interface Link {
  name: string;
  url: string;
}

export interface ReleaseHistoryEntry {
  release: string;
  ring: Ring;
}

/** One technology in data.json. */
export interface RadarEntry {
  id: string;
  title: string;
  label: string;
  description: string;
  reason: string;
  recommendation: string;
  support: string;
  quadrant: Quadrant;
  ring: Ring;
  trend: string;
  since?: string;
  links: Link[];
  related: Related[];
  releaseHistory: ReleaseHistoryEntry[];
  lastChangedRelease: string | null;
}

export interface ChangeItem {
  id: string;
  title: string;
  quadrant: Quadrant;
  type: ChangeType;
  previousRing: Ring | null;
  currentRing: Ring;
  reason: string;
}

export interface Changes {
  previousRelease: string | null;
  items: ChangeItem[];
}

/** radar/data.json and radar/releases/<version>/data.json. */
export interface ReleaseData {
  date: string;
  entries: RadarEntry[];
  changes: Changes;
}

/** One blip in the legacy D3 radar's old/config.json (int-indexed). */
export interface LegacyEntry {
  quadrant: number;
  ring: number;
  label: string;
  active: boolean;
  moved: number;
  link: string;
}

/** old/config.json and old/releases/<version>/config.json. */
export interface LegacyConfig {
  date: string;
  entries: LegacyEntry[];
}
