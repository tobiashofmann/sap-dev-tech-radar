/*!
 * toml2markdown
 * Copyright(c) 2026 Tobias Hofmann
 * Apache Licensed
 */
'use strict';

import fs from 'node:fs';
import { load } from 'js-toml';
import { glob } from 'glob';
import { validateEntry } from './convert.ts';
import type { Definition, Quadrant } from './types.d.ts';

// Writes all technologies as Markdown tables, one per quadrant, to
// radar/radar.md.
const DEFINITIONS = './definitions/**/*.toml';
const OUTPUT_DIR = './radar';
const OUTPUT_FILE = `${OUTPUT_DIR}/radar.md`;

const QUADRANTS: Quadrant[] = ['Tools', 'Frameworks', 'UI', 'Technology'];

// the same columns for every table, empty where an entry doesn't set a value
const COLUMNS: { header: string; value: (entry: Definition) => string | undefined }[] = [
  { header: 'Label', value: ({ config }) => config.label },
  { header: 'Ring', value: ({ config }) => config.ring },
  { header: 'Trend', value: ({ config }) => config.trend },
  { header: 'Since', value: ({ config }) => config.since },
  { header: 'Related', value: ({ config }) => config.related?.join(', ') },
  { header: 'Support', value: ({ page }) => page.support }
];

/**
 * Keeps a value inside its table cell: a pipe would start a new column, a
 * line break would end the row.
 * @param value
 */
function toCell(value: string | undefined): string {
  return String(value ?? '').trim().replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

/**
 * One Markdown table row.
 * @param cells
 */
function toRow(cells: string[]): string {
  return `| ${cells.join(' | ')} |\n`;
}

/**
 * Reads every definition file and writes the Markdown file.
 * @throws {Error} for an unparsable or invalid definition, before anything is written
 */
function writeMarkdown(): void {
  const entries = glob.sync(DEFINITIONS).map((file) => {
    try {
      const data: unknown = load(fs.readFileSync(file, 'utf8'));
      validateEntry(data, file);
      return data as Definition;
    } catch (err) {
      throw new Error(`"${file}": ${(err as Error).message}`, { cause: err });
    }
  });

  const sections = QUADRANTS.map((quadrant) => {
    const rows = entries
      .filter(({ config }) => config.quadrant === quadrant)
      .sort((a, b) => a.config.label.localeCompare(b.config.label));
    if (!rows.length) {
      return '';
    }
    return `# ${quadrant}\n\n`
      + toRow(COLUMNS.map(({ header }) => header))
      + toRow(COLUMNS.map(() => '---'))
      + rows.map((entry) => toRow(COLUMNS.map(({ value }) => toCell(value(entry))))).join('');
  });

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, sections.filter(Boolean).join('\n'));
  console.log(`wrote ${OUTPUT_FILE} (${entries.length} technologies)`);
}

writeMarkdown();
