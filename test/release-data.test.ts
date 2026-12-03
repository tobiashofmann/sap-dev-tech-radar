import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  buildEntry,
  resolveRelated,
  lastChangedRelease,
  computeChanges,
  writeReleaseData,
  deriveAndArchiveReleaseData
} from '../release-data.ts';
import { getReleaseTags } from '../history.ts';
import type { ReleaseData, ReleaseHistoryEntry } from '../types.d.ts';
import {
  REF_UI_ADOPT,
  REF_TECHNOLOGY_USE,
  REF_TOOLS_HOLD,
  REF_FRAMEWORKS_STOP,
  REF_DEPRECATED,
  FIXTURES,
  entryByFilename
} from './fixtures.ts';

describe('release-data.ts: buildEntry() - one reference per quadrant/ring, plus deprecated', () => {
  for (const ref of FIXTURES) {
    test(`${ref.data.config.quadrant}/${ref.data.config.ring} builds the expected enriched shape`, () => {
      const entry = buildEntry(ref.data, ref.filename, entryByFilename, []);
      assert.equal(entry.id, ref.filename);
      assert.equal(entry.title, ref.data.page.title);
      assert.equal(entry.label, ref.data.config.label);
      assert.equal(entry.description, ref.data.page.description);
      assert.equal(entry.reason, ref.data.page.reason);
      assert.equal(entry.support, ref.data.page.support);
      assert.equal(entry.quadrant, ref.data.config.quadrant);
      assert.equal(entry.ring, ref.data.config.ring);
      assert.equal(entry.trend, ref.data.config.trend);
      assert.deepEqual(entry.links, [{ name: 'Homepage', url: ref.data.links.Homepage }]);
      assert.equal(entry.lastChangedRelease, null); // empty history passed in
    });
  }

  test('recommendation falls back to reason when not set in TOML', () => {
    const entry = buildEntry(REF_UI_ADOPT.data, REF_UI_ADOPT.filename, entryByFilename, []);
    assert.equal(entry.recommendation, REF_UI_ADOPT.data.page.reason);
  });

  test('an explicit recommendation is kept as-is, not overwritten by reason', () => {
    const entry = buildEntry(REF_TECHNOLOGY_USE.data, REF_TECHNOLOGY_USE.filename, entryByFilename, []);
    assert.equal(entry.recommendation, REF_TECHNOLOGY_USE.data.page.recommendation);
    assert.notEqual(entry.recommendation, entry.reason);
  });

  test('"since" is only present for a DEPRECATED entry', () => {
    const live = buildEntry(REF_UI_ADOPT.data, REF_UI_ADOPT.filename, entryByFilename, []);
    assert.equal(live.since, undefined);

    const deprecated = buildEntry(REF_DEPRECATED.data, REF_DEPRECATED.filename, entryByFilename, []);
    assert.equal(deprecated.since, '2026-06');
  });

  test('`related` ids resolve to {id, title, quadrant, ring} of the referenced entry', () => {
    const entry = buildEntry(REF_TECHNOLOGY_USE.data, REF_TECHNOLOGY_USE.filename, entryByFilename, []);
    assert.deepEqual(entry.related, [
      { id: 'ref-ui-adopt', title: REF_UI_ADOPT.data.page.title, quadrant: 'UI', ring: 'ADOPT' }
    ]);
  });

  test('entries without `related` get an empty array, not undefined', () => {
    const entry = buildEntry(REF_TOOLS_HOLD.data, REF_TOOLS_HOLD.filename, entryByFilename, []);
    assert.deepEqual(entry.related, []);
  });
});

describe('release-data.ts: resolveRelated()', () => {
  test('throws for a related id that matches no known entry', () => {
    assert.throws(
      () => resolveRelated(['does-not-exist'], REF_FRAMEWORKS_STOP.filename, entryByFilename),
      /related id "does-not-exist" does not match/
    );
  });

  test('returns [] for no related ids', () => {
    assert.deepEqual(resolveRelated(undefined, 'x', entryByFilename), []);
    assert.deepEqual(resolveRelated([], 'x', entryByFilename), []);
  });
});

describe('release-data.ts: lastChangedRelease()', () => {
  test('null when there is no release history yet', () => {
    assert.equal(lastChangedRelease('ADOPT', []), null);
  });

  test('the most recent release when its ring still matches the current one', () => {
    const history: ReleaseHistoryEntry[] = [{ release: '2025-06', ring: 'USE' }, { release: '2025-12', ring: 'USE' }];
    assert.equal(lastChangedRelease('USE', history), '2025-12');
  });

  test('null when the ring changed since the most recent release (change happened in the current draft)', () => {
    const history: ReleaseHistoryEntry[] = [{ release: '2025-06', ring: 'USE' }, { release: '2025-12', ring: 'USE' }];
    assert.equal(lastChangedRelease('HOLD', history), null);
  });
});

describe('release-data.ts: computeChanges()', () => {
  test('classifies new / moved / deprecated correctly across the reference set', () => {
    const entries = [
      { filename: REF_UI_ADOPT.filename, data: REF_UI_ADOPT.data }, // no prior history -> new
      { filename: REF_TECHNOLOGY_USE.filename, data: REF_TECHNOLOGY_USE.data }, // ADOPT -> USE -> moved
      { filename: REF_TOOLS_HOLD.filename, data: REF_TOOLS_HOLD.data }, // unchanged -> no change item
      { filename: REF_DEPRECATED.filename, data: REF_DEPRECATED.data } // STOP -> DEPRECATED -> deprecated
    ];
    const historyByFilename: Record<string, ReleaseHistoryEntry[]> = {
      [REF_TECHNOLOGY_USE.filename]: [{ release: '2025-12', ring: 'ADOPT' }],
      [REF_TOOLS_HOLD.filename]: [{ release: '2025-12', ring: 'HOLD' }],
      [REF_DEPRECATED.filename]: [{ release: '2025-12', ring: 'STOP' }]
    };

    const { items } = computeChanges(entries, historyByFilename);
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));

    assert.equal(byId[REF_UI_ADOPT.filename].type, 'new');
    assert.equal(byId[REF_UI_ADOPT.filename].previousRing, null);

    assert.equal(byId[REF_TECHNOLOGY_USE.filename].type, 'moved');
    assert.equal(byId[REF_TECHNOLOGY_USE.filename].previousRing, 'ADOPT');
    assert.equal(byId[REF_TECHNOLOGY_USE.filename].currentRing, 'USE');

    assert.equal(byId[REF_DEPRECATED.filename].type, 'deprecated');

    // unchanged ring -> left out entirely
    assert.equal(byId[REF_TOOLS_HOLD.filename], undefined);
  });

  test('items are sorted by ring order (ADOPT..STOP, then DEPRECATED)', () => {
    const entries = [
      { filename: REF_DEPRECATED.filename, data: REF_DEPRECATED.data },
      { filename: REF_UI_ADOPT.filename, data: REF_UI_ADOPT.data }
    ];
    const historyByFilename: Record<string, ReleaseHistoryEntry[]> = { [REF_DEPRECATED.filename]: [{ release: '2025-12', ring: 'STOP' }] };
    const { items } = computeChanges(entries, historyByFilename);
    assert.deepEqual(items.map((i) => i.id), [REF_UI_ADOPT.filename, REF_DEPRECATED.filename]);
  });
});

describe('release-data.ts: computeChanges() once the current release is tagged', () => {
  test('compares against the release before it, not against its own tag', (t) => {
    // an isolated repo, so the tags don't depend on this repo's releases
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'sdtr-changes-'));
    const cwd = process.cwd();
    t.after(() => {
      process.chdir(cwd);
      fs.rmSync(repo, { recursive: true, force: true });
    });
    process.chdir(repo);
    const git = (...args: string[]) => execFileSync('git', [
      '-c', 'user.name=test', '-c', 'user.email=test@example.com',
      '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args
    ], { stdio: 'ignore' });
    git('init');
    git('commit', '--allow-empty', '-m', 'release');
    git('tag', '2026.6');
    git('tag', '2026.12'); // dot form, as released on GitHub
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-15T12:00:00Z') });

    const entries = [REF_UI_ADOPT, REF_TECHNOLOGY_USE, REF_TOOLS_HOLD].map(({ filename, data }) => ({ filename, data }));
    const { previousRelease, items } = computeChanges(entries, {
      [REF_UI_ADOPT.filename]: [{ release: '2026-12', ring: 'ADOPT' }], // new in this release
      [REF_TECHNOLOGY_USE.filename]: [{ release: '2026-06', ring: 'ADOPT' }, { release: '2026-12', ring: 'USE' }],
      [REF_TOOLS_HOLD.filename]: [{ release: '2026-06', ring: 'HOLD' }, { release: '2026-12', ring: 'HOLD' }]
    });

    assert.equal(previousRelease, '2026-06');
    assert.deepEqual(items.map((i) => [i.id, i.type, i.previousRing]), [
      [REF_UI_ADOPT.filename, 'new', null],
      [REF_TECHNOLOGY_USE.filename, 'moved', 'ADOPT']
    ]);
  });
});

describe('release-data.ts: writeReleaseData()', () => {
  test('writes radar/data.json with every entry built, a version-labelled date, and the changes block', (t) => {
    const writeFile = t.mock.method(fs, 'writeFileSync', () => {});

    const entries = FIXTURES.map(({ filename, data }) => ({ filename, data }));
    writeReleaseData(entries, entryByFilename, {});

    assert.equal(writeFile.mock.callCount(), 1);
    const [filePath, body] = writeFile.mock.calls[0].arguments as unknown as [string, string];
    assert.equal(filePath, './radar/data.json');

    const data: ReleaseData = JSON.parse(body);
    assert.match(data.date, /^\d{4}-\d{2}(-draft)?$/);
    assert.equal(data.entries.length, FIXTURES.length);
    assert.deepEqual(data.entries.map((e) => e.id).sort(), FIXTURES.map((f) => f.filename).sort());
    // no history passed in for any entry -> every one is "new"
    assert.equal(data.changes.items.length, FIXTURES.length);
    assert.ok(data.changes.items.every((i) => i.type === 'new'));
  });

  test('a technology with unchanged ring history produces no change item, but is still included in entries', (t) => {
    const writeFile = t.mock.method(fs, 'writeFileSync', () => {});

    const entries = [{ filename: REF_UI_ADOPT.filename, data: REF_UI_ADOPT.data }];
    const historyByFilename: Record<string, ReleaseHistoryEntry[]> = { [REF_UI_ADOPT.filename]: [{ release: '2025-12', ring: 'ADOPT' }] };
    writeReleaseData(entries, entryByFilename, historyByFilename);

    const body = writeFile.mock.calls.at(-1)!.arguments[1] as string;
    const data: ReleaseData = JSON.parse(body);
    assert.equal(data.entries.length, 1);
    assert.equal(data.entries[0].lastChangedRelease, '2025-12');
    assert.deepEqual(data.changes.items, []);
  });
});

describe('release-data.ts: deriveAndArchiveReleaseData() (reads this repo\'s real git history, read-only; fs mocked so nothing is actually written)', () => {
  test('when every release is already archived, only the manifest is (re-)written, not any per-release snapshot', (t) => {
    t.mock.method(fs, 'existsSync', () => true);
    const mkdir = t.mock.method(fs, 'mkdirSync', () => {});
    const writeFile = t.mock.method(fs, 'writeFileSync', () => {});

    deriveAndArchiveReleaseData();

    assert.equal(mkdir.mock.callCount(), 1); // just the top-level releases dir
    assert.equal(writeFile.mock.callCount(), 1); // just manifest.json
    const [manifestPath, manifestBody] = writeFile.mock.calls[0].arguments as unknown as [string, string];
    assert.match(manifestPath, /manifest\.json$/);
    assert.deepEqual(JSON.parse(manifestBody), getReleaseTags().map((t) => t.version));
  });

  test('when a release is not yet archived, its data.json is written in addition to the manifest', (t) => {
    t.mock.method(fs, 'existsSync', () => false);
    const mkdir = t.mock.method(fs, 'mkdirSync', () => {});
    const writeFile = t.mock.method(fs, 'writeFileSync', () => {});

    deriveAndArchiveReleaseData();

    const tagCount = getReleaseTags().length;
    assert.equal(mkdir.mock.callCount(), 1 + tagCount); // releases dir + one per release
    assert.equal(writeFile.mock.callCount(), tagCount + 1); // one data.json per release + manifest

    // every per-release write (all but the last, the manifest) is valid,
    // dated JSON with the shape the Vue app's release selector expects
    for (const call of writeFile.mock.calls.slice(0, -1)) {
      const body = call.arguments[1] as string;
      const data: ReleaseData = JSON.parse(body);
      assert.match(data.date, /^\d{4}-\d{2}$/);
      assert.ok(Array.isArray(data.entries));
      assert.ok(Array.isArray(data.changes.items));
    }
  });
});
