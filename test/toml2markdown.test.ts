import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// toml2markdown.ts is a top-level script working relative to process.cwd(),
// so it is run for real against a fixture definitions/ directory.

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sdtr-markdown-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));

/**
 * Writes a definition file into the fixture directory.
 * @param label
 * @param support
 * @param extra additional [config] lines
 */
function writeDefinition(label: string, support: string, extra = ''): void {
  fs.mkdirSync(path.join(root, 'definitions/tools'), { recursive: true });
  fs.writeFileSync(path.join(root, `definitions/tools/${label.toLowerCase()}.toml`), `
[page]
title = "${label}"
description = "d"
reason = "r"
support = "${support}"

[config]
label = "${label}"
ring = "${extra.includes('since') ? 'DEPRECATED' : 'USE'}"
quadrant = "Tools"
active = true
moved = 0
trend = "stable"
${extra}
`);
}

test('writes one table with the same columns for every row, sorted by label', () => {
  writeDefinition('Beta', 'a | b', 'since = "2026-06"\nrelated = ["alpha"]');
  writeDefinition('Alpha', 'Supported');

  const result = spawnSync(process.execPath, [path.join(process.cwd(), 'toml2markdown.ts')], { cwd: root, encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(root, 'radar/radar.md'), 'utf8'), [
    '# Tools',
    '',
    '| Label | Ring | Trend | Since | Related | Support |',
    '| --- | --- | --- | --- | --- | --- |',
    '| Alpha | USE | stable |  |  | Supported |',
    '| Beta | DEPRECATED | stable | 2026-06 | alpha | a \\| b |',
    ''
  ].join('\n'));
});
