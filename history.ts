/*!
 * release history derivation
 * Copyright(c) 2026 Tobias Hofmann
 * Apache Licensed
 */
'use strict';

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { load } from 'js-toml';
import { json2config } from './convert.ts';
import type { Definition, LegacyEntry, Quadrant, ReleaseHistoryEntry, Ring } from './types.d.ts';

/** A git tag that marks a published release. */
interface ReleaseTag {
  tag: string;
  version: string;
}

const RELEASES_DIR = './old/releases';
const RELEASE_TAG_PATTERN = /^\d{4}[.-]\d{1,2}$/;
const RING_ORDER: Record<Ring, number> = { ADOPT: 0, USE: 1, HOLD: 2, STOP: 3, DEPRECATED: 4 };
const CANONICAL_RINGS: readonly Ring[] = ['ADOPT', 'USE', 'HOLD', 'STOP', 'DEPRECATED'];
const CANONICAL_QUADRANTS: readonly Quadrant[] = ['UI', 'Technology', 'Tools', 'Frameworks'];

/**
 * Normalizes a single value against a canonical, case-sensitive list by
 * comparing case-insensitively - a typo'd historical TOML (e.g. "Adopt" or
 * "frameworks" instead of "ADOPT"/"Frameworks") still resolves to the
 * correct canonical spelling instead of silently mismatching everywhere
 * that compares ring/quadrant strings exactly. Values that don't match any
 * canonical entry are left untouched, so real typos/garbage still surface
 * as errors elsewhere rather than being silently swallowed here.
 * @param value
 * @param canonical
 */
function normalizeCase(value: string | undefined, canonical: readonly string[]): string | undefined {
  if (!value) {
    return value;
  }
  const match = canonical.find((c) => c.toUpperCase() === value.toUpperCase());
  return match || value;
}

/**
 * Normalizes the ring/quadrant casing on a just-parsed historical TOML's
 * [config] table in place, against the same current CANONICAL_RINGS/
 * CANONICAL_QUADRANTS this module validates ring order with.
 * @param parsed parsed TOML (mutated in place)
 * @returns the same object, for chaining
 */
function normalizeParsedConfig<T>(parsed: T): T {
  const config = (parsed as { config?: { ring?: string; quadrant?: string } } | null | undefined)?.config;
  if (config) {
    config.ring = normalizeCase(config.ring, CANONICAL_RINGS);
    config.quadrant = normalizeCase(config.quadrant, CANONICAL_QUADRANTS);
  }
  return parsed;
}

// Note: old/config.json and old/html/*.html are gitignored in this repo
// (see .gitignore), so they were never committed at any past release tag -
// `git show <tag>:old/config.json` would always come back empty (and, before
// the old/ vs radar/ split, `radar/config.json` never was either). Instead,
// every past release's config.json is reconstructed from the definitions/
// TOML files as they existed at that tag (same mapping convert.ts uses for
// the current build), which also works retroactively for releases tagged
// before this history mechanism existed.

/**
 * Normalizes a git tag (e.g. "2025.6" or "2026-06") to the canonical
 * "YYYY-MM" release version string (zero-padded, dash).
 * @param tag
 */
function normalizeTagToVersion(tag: string): string {
  const [year, month] = tag.split(/[.-]/);
  return `${year}-${month.padStart(2, '0')}`;
}

/**
 * Lists all git tags that look like a published release, oldest first.
 */
function getReleaseTags(): ReleaseTag[] {
  let raw: string;
  try {
    // stderr suppressed - running outside any git repo (e.g. an isolated
    // test fixture) is a caught, expected outcome here, not something
    // that should print git's own "fatal: ..." noise to the console
    raw = execFileSync('git', ['tag', '--list'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (err) {
    console.error('Could not read git tags, skipping release history derivation:', (err as Error).message);
    return [];
  }

  return raw
    .split('\n')
    .map((tag) => tag.trim())
    .filter((tag) => RELEASE_TAG_PATTERN.test(tag))
    .map((tag) => ({ tag, version: normalizeTagToVersion(tag) }))
    .sort((a, b) => a.version.localeCompare(b.version));
}

/**
 * Returns a file's content at a given git ref, or null if it didn't exist there.
 * @param tag
 * @param relPath path relative to the repo root, e.g. "definitions/ui/mdk.toml"
 */
function getFileAtTag(tag: string, relPath: string): string | null {
  try {
    // stderr is suppressed (not inherited) - a missing tag/path is an
    // expected, caught outcome here, not something that should print
    // git's own "fatal: ..." noise to the console
    return execFileSync('git', ['show', `${tag}:${relPath}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (err) {
    return null;
  }
}

/**
 * Lists every definitions/**\/*.toml path that existed at a given tag.
 * @param tag
 */
function listDefinitionFilesAtTag(tag: string): string[] {
  try {
    // stderr suppressed, same reasoning as getFileAtTag() above
    const raw = execFileSync('git', ['ls-tree', '-r', '--name-only', tag, '--', 'definitions'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return raw
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.endsWith('.toml'));
  } catch (err) {
    console.error(`Could not list definitions/ at tag ${tag}:`, (err as Error).message);
    return [];
  }
}

/**
 * Derives each technology's ring-per-release history from git tags, and
 * reconstructs + archives a config.json snapshot per past release into
 * old/releases/. Nothing here is authored by hand - it's all read back
 * out of the definitions/ TOML files as they existed at each release tag.
 *
 * @param entries current definitions/**\/*.toml files
 * @returns ring history per filename, oldest first
 */
function deriveAndArchiveHistory(entries: Array<{ filename: string }>): Record<string, ReleaseHistoryEntry[]> {
  const tags = getReleaseTags();
  const currentFilenames = new Set(entries.map((e) => e.filename));
  const historyByFilename: Record<string, ReleaseHistoryEntry[]> = {};
  entries.forEach(({ filename }) => { historyByFilename[filename] = []; });

  if (tags.length === 0) {
    return historyByFilename;
  }

  fs.mkdirSync(RELEASES_DIR, { recursive: true });

  tags.forEach(({ tag, version }) => {
    const releaseDir = `${RELEASES_DIR}/${version}`;
    const snapshotPath = `${releaseDir}/config.json`;
    const alreadyArchived = fs.existsSync(snapshotPath);
    const releaseEntries: LegacyEntry[] = [];

    listDefinitionFilesAtTag(tag).forEach((relPath) => {
      const content = getFileAtTag(tag, relPath);
      if (content === null) {
        return;
      }

      let parsed: Definition;
      try {
        // a historical file is not validated - it is taken as it was released
        parsed = normalizeParsedConfig(load(content)) as unknown as Definition;
      } catch (err) {
        console.error(`Could not parse ${relPath} at tag ${tag}, skipping it for that release:`, (err as Error).message);
        return;
      }

      if (!parsed.config) {
        console.error(`${relPath} at tag ${tag} has no [config] table, skipping it for that release`);
        return;
      }

      const filename = path.basename(relPath, '.toml');
      const ring = parsed.config.ring;

      if (currentFilenames.has(filename)) {
        historyByFilename[filename].push({ release: version, ring });
      }

      if (!alreadyArchived && ring !== 'DEPRECATED') {
        releaseEntries.push(json2config(parsed, filename));
      }
    });

    if (!alreadyArchived) {
      fs.mkdirSync(releaseDir, { recursive: true });
      fs.writeFileSync(snapshotPath, JSON.stringify({ date: version, entries: releaseEntries }));
    }
  });

  fs.writeFileSync(
    `${RELEASES_DIR}/manifest.json`,
    JSON.stringify(tags.map((t) => t.version))
  );

  return historyByFilename;
}

/**
 * Throws if the current ring is earlier than the most recent released ring,
 * i.e. enforces Adopt -> Use -> Hold -> Stop -> Deprecated, forward only.
 * @param filename
 * @param currentRing
 * @param history oldest first
 */
function validateForwardOnly(filename: string, currentRing: Ring, history: ReleaseHistoryEntry[] | undefined): void {
  if (!history || history.length === 0) {
    return;
  }
  const last = history[history.length - 1];
  if (RING_ORDER[currentRing] < RING_ORDER[last.ring]) {
    throw new Error(
      `"${filename}": ring "${currentRing}" is a backward move from "${last.ring}" ` +
      `(released ${last.release}). Rings only move forward: Adopt -> Use -> Hold -> Stop -> Deprecated.`
    );
  }
}

export {
  deriveAndArchiveHistory,
  validateForwardOnly,
  getReleaseTags,
  getFileAtTag,
  listDefinitionFilesAtTag,
  normalizeParsedConfig,
  normalizeCase
};
