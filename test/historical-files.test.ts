import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// A release tag may contain a definition without [config] or [page]. The
// derivations have to skip it, not crash. Run for real in a throwaway git
// repo, as a child process, since both functions read the cwd's git history.

// a URL, not a path: on Windows "C:\..." is not a valid import specifier
const ROOT = pathToFileURL(process.cwd()).href;
const tmpDirs: string[] = [];

const GOOD = '[page]\ntitle = "Good"\ndescription = "d"\nreason = "r"\nsupport = "s"\n[links]\nhome = "https://example.com"\n[config]\nlabel = "Good"\nring = "USE"\nquadrant = "Tools"\nactive = true\nmoved = 0\ntrend = "stable"\n';
const NO_CONFIG = '[page]\ntitle = "Broken"\ndescription = "d"\nreason = "r"\nsupport = "s"\n';
const NO_PAGE = '[config]\nlabel = "NoPage"\nring = "USE"\nquadrant = "Tools"\nactive = true\nmoved = 0\ntrend = "stable"\n';

/** Creates a git repo with one tagged release containing the three files. */
function createRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdtr-hist-'));
  tmpDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'definitions/tools'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'definitions/tools/good.toml'), GOOD);
  fs.writeFileSync(path.join(dir, 'definitions/tools/noconfig.toml'), NO_CONFIG);
  fs.writeFileSync(path.join(dir, 'definitions/tools/nopage.toml'), NO_PAGE);
  const git = (...args: string[]) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'release');
  git('tag', '2026-06');
  return dir;
}

/** Runs a snippet with the repo as cwd; the snippet imports from the real modules. */
function run(dir: string, body: string) {
  const script = path.join(dir, 'run.mts');
  fs.writeFileSync(script, body.replaceAll('%ROOT%', ROOT));
  return spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
}

after(() => tmpDirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

describe('historical definition files without [config] / [page]', () => {
  test('history.ts skips a file without [config] and keeps the rest', () => {
    const dir = createRepo();
    const result = run(dir, `
      import { deriveAndArchiveHistory } from '%ROOT%/history.ts';
      const h = deriveAndArchiveHistory([{ filename: 'good' }, { filename: 'noconfig' }]);
      console.log(JSON.stringify(h));
    `);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /noconfig\.toml at tag 2026-06 has no \[config\] table/);
    assert.deepEqual(JSON.parse(result.stdout.trim()), { good: [{ release: '2026-06', ring: 'USE' }], noconfig: [] });
    const snapshot = JSON.parse(fs.readFileSync(path.join(dir, 'old/releases/2026-06/config.json'), 'utf8'));
    assert.ok(snapshot.entries.length >= 1);
  });

  test('release-data.ts skips a file without [config] or [page] and archives the rest', () => {
    const dir = createRepo();
    const result = run(dir, `
      import { deriveAndArchiveReleaseData } from '%ROOT%/release-data.ts';
      deriveAndArchiveReleaseData();
    `);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /noconfig\.toml at tag 2026-06 has no \[page\] or \[config\] table/);
    assert.match(result.stderr, /nopage\.toml at tag 2026-06 has no \[page\] or \[config\] table/);
    const data = JSON.parse(fs.readFileSync(path.join(dir, 'radar/releases/2026-06/data.json'), 'utf8'));
    assert.deepEqual(data.entries.map((e: { id: string }) => e.id), ['good']);
  });
});
