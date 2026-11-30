import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { ReleaseHistoryEntry } from '../types.d.ts';
import {
  normalizeCase,
  normalizeParsedConfig,
  validateForwardOnly,
  getReleaseTags,
  getFileAtTag,
  listDefinitionFilesAtTag,
  deriveAndArchiveHistory
} from '../history.ts';

const CANONICAL_RINGS = ['ADOPT', 'USE', 'HOLD', 'STOP', 'DEPRECATED'];
const CANONICAL_QUADRANTS = ['UI', 'Technology', 'Tools', 'Frameworks'];

// a release tag and a file known to exist at that tag in this repo's real
// history, used by the read-only git tests below (same approach as
// getReleaseTags()'s test: reads this repo's real git data, never writes).
const KNOWN_TAG = '2025.12';
const KNOWN_FILE = 'definitions/frameworks/abapcloud.toml';

describe('history.ts: normalizeCase()', () => {
  test('matches a canonical value case-insensitively', () => {
    assert.equal(normalizeCase('Adopt', CANONICAL_RINGS), 'ADOPT');
    assert.equal(normalizeCase('adopt', CANONICAL_RINGS), 'ADOPT');
    assert.equal(normalizeCase('ADOPT', CANONICAL_RINGS), 'ADOPT');
  });

  test('never turns "UI" (an acronym) into "Ui" - matches on full case-insensitive equality, not title-casing', () => {
    assert.equal(normalizeCase('ui', CANONICAL_QUADRANTS), 'UI');
    assert.equal(normalizeCase('Ui', CANONICAL_QUADRANTS), 'UI');
  });

  test('a mixed-case quadrant resolves to its canonical one-capital spelling', () => {
    assert.equal(normalizeCase('frameworks', CANONICAL_QUADRANTS), 'Frameworks');
    assert.equal(normalizeCase('FRAMEWORKS', CANONICAL_QUADRANTS), 'Frameworks');
  });

  test('leaves an unrecognized value untouched (not silently coerced)', () => {
    assert.equal(normalizeCase('Bogus', CANONICAL_RINGS), 'Bogus');
  });

  test('passes through falsy values unchanged', () => {
    assert.equal(normalizeCase(undefined, CANONICAL_RINGS), undefined);
    assert.equal(normalizeCase('', CANONICAL_RINGS), '');
  });
});

describe('history.ts: normalizeParsedConfig()', () => {
  test('normalizes both ring and quadrant casing on [config] in place', () => {
    const parsed = { config: { ring: 'Adopt', quadrant: 'ui' } };
    const result = normalizeParsedConfig(parsed);
    assert.equal(result, parsed); // same object, mutated in place
    assert.equal(parsed.config.ring, 'ADOPT');
    assert.equal(parsed.config.quadrant, 'UI');
  });

  test('is a no-op for already-canonical values', () => {
    const parsed = { config: { ring: 'STOP', quadrant: 'Technology' } };
    normalizeParsedConfig(parsed);
    assert.equal(parsed.config.ring, 'STOP');
    assert.equal(parsed.config.quadrant, 'Technology');
  });
});

describe('history.ts: validateForwardOnly()', () => {
  test('does not throw when there is no prior history', () => {
    assert.doesNotThrow(() => validateForwardOnly('x', 'ADOPT', []));
    assert.doesNotThrow(() => validateForwardOnly('x', 'ADOPT', undefined));
  });

  test('does not throw for a forward move or an unchanged ring', () => {
    const history: ReleaseHistoryEntry[] = [{ release: '2025-12', ring: 'ADOPT' }];
    assert.doesNotThrow(() => validateForwardOnly('x', 'USE', history)); // forward
    assert.doesNotThrow(() => validateForwardOnly('x', 'ADOPT', history)); // unchanged
  });

  test('throws for a backward move (e.g. STOP back to USE)', () => {
    const history: ReleaseHistoryEntry[] = [{ release: '2025-12', ring: 'STOP' }];
    assert.throws(() => validateForwardOnly('x', 'USE', history), /backward move from "STOP"/);
  });
});

describe('history.ts: getReleaseTags() (reads this repo\'s real git tags, read-only)', () => {
  test('returns the known release tags, oldest first, each normalized to YYYY-MM', () => {
    const tags = getReleaseTags();
    assert.ok(tags.length > 0, 'expected at least one release tag in this repo');
    for (const { version } of tags) {
      assert.match(version, /^\d{4}-\d{2}$/);
    }
    const versions = tags.map((t) => t.version);
    assert.deepEqual(versions, [...versions].sort());
  });
});

describe('history.ts: getFileAtTag() (reads this repo\'s real git history, read-only)', () => {
  test('returns the file\'s content when it existed at that tag', () => {
    const content = getFileAtTag(KNOWN_TAG, KNOWN_FILE);
    assert.equal(typeof content, 'string');
    assert.ok(content!.includes('[config]'));
  });

  test('returns null when the path did not exist at that tag', () => {
    assert.equal(getFileAtTag(KNOWN_TAG, 'definitions/frameworks/does-not-exist.toml'), null);
  });

  test('returns null for a tag/ref that does not exist, instead of throwing', () => {
    assert.equal(getFileAtTag('not-a-real-tag', KNOWN_FILE), null);
  });
});

describe('history.ts: listDefinitionFilesAtTag() (reads this repo\'s real git history, read-only)', () => {
  test('lists every definitions/**/*.toml path that existed at that tag', () => {
    const files = listDefinitionFilesAtTag(KNOWN_TAG);
    assert.ok(files.length > 0, 'expected at least one definition file at this tag');
    assert.ok(files.includes(KNOWN_FILE));
    for (const file of files) {
      assert.ok(file.startsWith('definitions/'));
      assert.ok(file.endsWith('.toml'));
    }
  });

  test('returns an empty array for a tag/ref that does not exist, instead of throwing', () => {
    assert.deepEqual(listDefinitionFilesAtTag('not-a-real-tag'), []);
  });
});

describe('history.ts: deriveAndArchiveHistory() (reads this repo\'s real git history, read-only; fs mocked so nothing is actually written)', () => {
  test('returns an entry (even if empty) for every filename passed in, and nothing else', (t) => {
    t.mock.method(fs, 'existsSync', () => true);
    t.mock.method(fs, 'mkdirSync', () => {});
    t.mock.method(fs, 'writeFileSync', () => {});

    const history = deriveAndArchiveHistory([{ filename: 'not-a-real-technology-xyz' }]);
    assert.deepEqual(history, { 'not-a-real-technology-xyz': [] });
  });

  test('derives a non-empty, oldest-first, forward-only-shaped history for a technology with real release history', (t) => {
    t.mock.method(fs, 'existsSync', () => true);
    t.mock.method(fs, 'mkdirSync', () => {});
    t.mock.method(fs, 'writeFileSync', () => {});

    const history = deriveAndArchiveHistory([{ filename: 'abapcloud' }]);
    const entries = history.abapcloud;
    assert.ok(entries.length > 0, 'expected at least one past release for abapcloud');
    for (const { release, ring } of entries) {
      assert.match(release, /^\d{4}-\d{2}$/);
      assert.ok(CANONICAL_RINGS.includes(ring));
    }
    const releases = entries.map((e) => e.release);
    assert.deepEqual(releases, [...releases].sort());
  });

  test('when every release is already archived, only the manifest is (re-)written, not any per-release snapshot', (t) => {
    t.mock.method(fs, 'existsSync', () => true);
    const mkdir = t.mock.method(fs, 'mkdirSync', () => {});
    const writeFile = t.mock.method(fs, 'writeFileSync', () => {});

    deriveAndArchiveHistory([{ filename: 'abapcloud' }]);

    assert.equal(mkdir.mock.callCount(), 1); // just the top-level releases dir
    assert.equal(writeFile.mock.callCount(), 1); // just manifest.json
    const [manifestPath, manifestBody] = writeFile.mock.calls[0].arguments as unknown as [string, string];
    assert.match(manifestPath, /manifest\.json$/);
    const manifest = JSON.parse(manifestBody);
    assert.deepEqual(manifest, getReleaseTags().map((t) => t.version));
  });

  test('when a release is not yet archived, its snapshot is written in addition to the manifest', (t) => {
    t.mock.method(fs, 'existsSync', () => false);
    const mkdir = t.mock.method(fs, 'mkdirSync', () => {});
    const writeFile = t.mock.method(fs, 'writeFileSync', () => {});

    deriveAndArchiveHistory([{ filename: 'abapcloud' }]);

    const tagCount = getReleaseTags().length;
    assert.equal(mkdir.mock.callCount(), 1 + tagCount); // releases dir + one per release
    assert.equal(writeFile.mock.callCount(), tagCount + 1); // one snapshot per release + manifest
  });
});
