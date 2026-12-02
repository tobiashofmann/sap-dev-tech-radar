import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// clean.ts is a top-level script that deletes files relative to
// process.cwd(), so it is run for real - against fixture directories only.

const GENERATED = [
  'radar/index.html',
  'radar/releases/2026-06/data.json',
  'old/config.json',
  'old/releases/manifest.json',
  'old/html/some-technology.html',
  'old/html/removed-technology.html',
  '.c8-tmp/coverage.json',
  'coverage/index.html',
  'app/test-results/result.json',
  'app/playwright-report/index.html',
  'mcp/dist/index.js'
];

// hand-written, tracked or installed - must survive
const KEPT = [
  'definitions/ui/some-technology.toml',
  'template/template.html',
  'old/html/.gitkeep',
  'old/index.html',
  'old/deprecated.html',
  'design/DESIGN.md',
  'node_modules/some-package/index.js',
  'app/node_modules/some-package/index.js',
  'app/src/main.ts',
  'mcp/src/index.ts',
  'docs/FAQ.md'
];

const fixtureRoots: string[] = [];

/**
 * Creates a temporary directory containing the given files, each with its
 * own path as content.
 * @param files paths relative to the new directory
 * @returns the directory
 */
function createFixtureRoot(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdtr-clean-'));
  fixtureRoots.push(dir);
  for (const file of files) {
    fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), file);
  }
  return dir;
}

/**
 * Runs the real clean.ts with the given directory as cwd.
 * @param dir
 */
function runClean(dir: string, ...args: string[]) {
  return spawnSync(process.execPath, [path.join(process.cwd(), 'clean.ts'), ...args], { cwd: dir, encoding: 'utf8' });
}

/** Every file below a directory, as sorted relative paths. */
const filesIn = (dir: string): string[] => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
  .sort();

after(() => {
  fixtureRoots.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));
});

describe('clean.ts: deletes the generated artifacts', () => {
  test('removes every generated file and leaves everything else untouched', () => {
    const dir = createFixtureRoot([...GENERATED, ...KEPT]);
    const result = runClean(dir, '--force');

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(filesIn(dir), [...KEPT].sort());
    for (const file of KEPT) {
      assert.equal(fs.readFileSync(path.join(dir, file), 'utf8'), file);
    }
    // the generated directories themselves are gone, not just emptied
    for (const gone of ['radar', 'old/releases', 'mcp/dist', 'coverage']) {
      assert.equal(fs.existsSync(path.join(dir, gone)), false, gone);
    }
    assert.match(result.stdout, /deleted \.\/radar\n/);
    assert.match(result.stdout, /deleted 2 detail page\(s\)/);
  });

  test('refuses to delete release archives when there are no release tags, deleting nothing', () => {
    const files = [...GENERATED, ...KEPT];
    const dir = createFixtureRoot(files);
    const result = runClean(dir);

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /No release tags found/);
    assert.deepEqual(filesIn(dir), files.sort());
  });

  test('succeeds when there is nothing to delete', () => {
    const dir = createFixtureRoot(KEPT);
    const result = runClean(dir);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /nothing to delete/);
    assert.deepEqual(filesIn(dir), [...KEPT].sort());
  });

  for (const marker of ['definitions/ui/some-technology.toml', 'template/template.html']) {
    test(`refuses to run outside the repo root (no ${marker.split('/')[0]}/), deleting nothing`, () => {
      const files = [...GENERATED, ...KEPT].filter((file) => file !== marker);
      const dir = createFixtureRoot(files);
      const result = runClean(dir);

      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Nothing was deleted/);
      assert.deepEqual(filesIn(dir), files.sort());
    });
  }
});
