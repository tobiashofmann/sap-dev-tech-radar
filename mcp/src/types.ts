/*
 * The data shape comes from the repo root's types.d.ts, shared with the
 * conversion pipeline and the web app. Only the value lists the tools need
 * at runtime live here; the checks below fail the build if they and the
 * shared types drift apart.
 */
import type { Quadrant, RadarEntry, Ring } from "../../types.d.ts";

export type { ChangeItem, Link, Quadrant, Related, ReleaseData, ReleaseHistoryEntry, Ring } from "../../types.d.ts";

/** One technology in data.json. */
export type Technology = RadarEntry;

export const RINGS = ["ADOPT", "USE", "HOLD", "STOP", "DEPRECATED"] as const satisfies readonly Ring[];

export const QUADRANTS = ["Tools", "Frameworks", "UI", "Technology"] as const satisfies readonly Quadrant[];

/** Only compiles if nothing is left over, i.e. the lists above are complete. */
type NothingMissing<Missing extends never> = Missing;
export type AllRingsListed = NothingMissing<Exclude<Ring, (typeof RINGS)[number]>>;
export type AllQuadrantsListed = NothingMissing<Exclude<Quadrant, (typeof QUADRANTS)[number]>>;
