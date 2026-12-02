/*!
 * deletes generated artifacts
 * Copyright(c) 2026 Tobias Hofmann
 * Apache Licensed
 */
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// Everything the build, the tests and the QA reports generate. An explicit
// list on purpose, not "whatever .gitignore matches": ignored files also
// include installed dependencies (node_modules/) and local editor or tool
// folders (.idea/, .continue/), which stay.
const GENERATED = [
  './radar', // app build, data.json, release archives, old/ copy, QA reports
  './old/config.json',
  './old/releases',
  './.c8-tmp', // coverage working data
  './coverage',
  './app/test-results', // Playwright output
  './app/playwright-report',
  './mcp/dist' // .mcp.json runs the server from here - rebuild it afterwards
];

// old/html/ also holds the tracked .gitkeep, so only the generated detail
// pages in it are deleted
const DETAIL_PAGES_DIR = './old/html';

/**
 * Whether the repository has at least one release tag (YYYY-MM or YEAR.COUNTER).
 * @returns false if there are none or git can't tell
 */
function hasReleaseTags(): boolean {
  try {
    const tags = execFileSync('git', ['tag', '--list'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return tags.split('\n').some((tag) => /^\d{4}[.-]\d{1,2}$/.test(tag.trim()));
  } catch {
    return false;
  }
}

/**
 * Deletes every generated artifact below the current directory, which has to
 * be the repo root. A path that doesn't exist is skipped, so running this
 * twice is fine.
 * @throws {Error} outside the repo root, before anything is deleted
 */
function clean(): void {
  // names like radar/ or coverage/ are too common to delete them just anywhere
  for (const marker of ['./definitions', './template/template.html']) {
    if (!fs.existsSync(marker)) {
      throw new Error(`${marker} not found - run this from the repo root. Nothing was deleted.`);
    }
  }

  // the release archives are rebuilt from the git tags only
  const archives = ['./radar/releases', './old/releases'].filter((dir) => fs.existsSync(dir));
  if (archives.length && !process.argv.includes('--force') && !hasReleaseTags()) {
    throw new Error(`No release tags found, so ${archives.join(' and ')} could not be rebuilt. Fetch the tags (git fetch --tags) or pass --force. Nothing was deleted.`);
  }

  const detailPages = fs.existsSync(DETAIL_PAGES_DIR)
    ? fs.readdirSync(DETAIL_PAGES_DIR)
      .filter((file) => file.endsWith('.html'))
      .map((file) => `./${path.posix.join(DETAIL_PAGES_DIR, file)}`)
    : [];

  const existing = [...GENERATED, ...detailPages].filter((target) => fs.existsSync(target));
  existing.forEach((target) => fs.rmSync(target, { recursive: true, force: true }));

  // the detail pages are one line, not a hundred
  existing.filter((target) => !detailPages.includes(target)).forEach((target) => console.log(`deleted ${target}`));
  if (detailPages.length) {
    console.log(`deleted ${detailPages.length} detail page(s) in ${DETAIL_PAGES_DIR}`);
  }
  if (!existing.length) {
    console.log('nothing to delete');
  }
}

clean();
