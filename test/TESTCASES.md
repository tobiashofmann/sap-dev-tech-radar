# Test Overview

This document describes what is tested in this repository today, with which frameworks,
and lists, per area, a table of which function/component is covered by which test — and
what's still missing.

## What is tested?

- The **TOML → JSON/HTML conversion pipeline** (`convert.ts`, `history.ts`,
  `release-data.ts`, plus `index.ts`'s orchestration of them): the pure functions, largely
  free of filesystem side effects, that translate TOML data into the legacy D3 config, the
  generated detail pages, and the Vue app JSON (`radar/data.json`); and, for `index.ts`
  itself, an end-to-end run against a fixture `definitions/` directory in an isolated temp
  repo, verifying the actual files it writes. `clean.ts` is run the same way against
  fixture directories, and so is `toml2markdown.ts` (`test/toml2markdown.test.ts`: columns, sorting,
  escaping).
- The **Vue app** under `app/`: unit tests of its modules, component tests of its pages, and
  browser tests of the built app.

**Not tested**: the MCP server under `mcp/` (CI only builds it). `AboutPage.vue` and
`PrivacyPage.vue` are only visited by a browser test.

## What is it tested with?

- **[`node:test`](https://nodejs.org/api/test.html)** + **`node:assert/strict`** — Node's
  built-in test runner for the pipeline, run via `npm run test`. Tests live under
  `test/*.test.ts`, with shared fixtures in `test/fixtures.ts`. Node runs the TypeScript
  directly; `npm run typecheck` checks the types.
- **`c8`** — code coverage for the pipeline tests (`npm run test:coverage`).
- **[Vitest](https://vitest.dev/)** + **`@vue/test-utils`** in **jsdom** — the app's tests
  under `app/test/*.test.ts`, run via `npm run test:app`. Their types are checked by
  `npm run typecheck` inside `app/` (part of the app build).
- **`eslint`** (+ `@typescript-eslint/parser`, `eslint-plugin-html`, `eslint-plugin-toml`) —
  linting, not a test framework in the strict sense, but part of quality assurance
  (`npm run lint`).
- **[Playwright](https://playwright.dev/)** (Chromium) — browser tests under `app/e2e/*.spec.ts`
  against the built app, run via `npm run test:e2e`. They run in CI and in the deploy
  workflow (a failure stops the deploy), but not as part of `npm run qa`. **`mcp/`** has no test framework set up.

---

## Conversion (`convert.ts` / `history.ts` / `release-data.ts` / `index.ts`)

| Use case | File | Function | Covered by | Status |
|---|---|---|---|---|
| Convert TOML | convert.ts | `json2config()` | `convert.test.ts` — "json2config() - one reference per quadrant/ring" (all 4 quadrant/ring combinations) | ✅ present |
| Convert TOML | convert.ts | `validateEntry()` (pure per-entry check `index.ts` runs before writing anything) | `convert.test.ts` — "validateEntry()": all 5 reference entries accepted; invalid ring, invalid quadrant, missing `since`, missing `[page]`/`[config]` table rejected | ✅ present |
| Convert TOML | convert.ts | `validateEntry()` — `[links]` values must be http(s) URLs | `convert.test.ts` — "validateEntry() - [links] must be plain web links" | ✅ present |
| Convert TOML | convert.ts | `escapeHtml()` / `renderRichText()` (escaping of TOML values on the legacy pages, formatting-tag allow-list) | `convert.test.ts` — "escapeHtml() / renderRichText()"; end-to-end in `index.test.ts` — "TOML values are escaped on the generated legacy pages" | ✅ present |
| Convert TOML | convert.ts | `createCONFIG()` — validation | `convert.test.ts` — invalid ring, invalid quadrant, invalid `since`, valid DEPRECATED case | ✅ present |
| Convert TOML | convert.ts | `createCONFIG()` — happy path (valid non-DEPRECATED entry, `old/config.json` is written) | — | ❌ missing |
| Convert TOML | convert.ts | `createHTML()` / `conv2html()` (incl. internal helpers `renderRelated`, `renderReleaseHistory`, `getReplaceColor`, `replacePlaceholder`, `loadHtmlTemplate`, `writeHtmlToFile`) | — | ❌ missing |
| Convert TOML | convert.ts | `createDeprecatedPage()` | — | ❌ missing |
| Convert TOML | index.ts | End-to-end run (`node index.ts` against fixture `definitions/`, checking the generated artifacts `old/config.json`, `old/html/*.html`, `old/deprecated.html`, `radar/data.json`) | `index.test.ts` — "index.ts: end-to-end run against a fixture definitions/ directory" | ✅ present |
| Convert TOML | index.ts | Failing run: invalid definitions (bad ring, unknown `related` id, malformed `since`, unparsable TOML, missing `[config]`) exit non-zero, report every problem, and write no `radar/data.json`/`old/config.json`/`old/html/` | `index.test.ts` — "index.ts: invalid definitions fail the run before anything is written" | ✅ present |
| Convert TOML | publish-old.ts | Copies `old/` to `radar/old/` (fresh copy, stale files from an earlier copy removed); non-zero exit when `old/index.html` is missing | `index.test.ts` — "publish-old.ts: copies the legacy site to radar/old/" | ✅ present |
| Delete generated artifacts | clean.ts | `npm run clean`: removes every generated path and nothing else, succeeds when there is nothing to delete, refuses to run outside the repo root | `clean.test.ts` — "clean.ts: deletes the generated artifacts" | ✅ present |
| Find and set release dates | convert.ts | `currentYearMonth()`, `getReplaceColor()` | `convert.test.ts` | ✅ present |
| Build history info | history.ts | historical file without `[config]`/`[page]` is skipped, not a crash | `historical-files.test.ts` | ✅ present |
| Build history info | history.ts | `normalizeCase()` | `history.test.ts` — "normalizeCase()" | ✅ present |
| Build history info | history.ts | `normalizeParsedConfig()` | `history.test.ts` — "normalizeParsedConfig()" | ✅ present |
| Build history info | history.ts | `validateForwardOnly()` | `history.test.ts` — "validateForwardOnly()" | ✅ present |
| Build history info | history.ts | `getFileAtTag()` | `history.test.ts` — "getFileAtTag() (reads this repo's real git history, read-only)" | ✅ present |
| Build history info | history.ts | `listDefinitionFilesAtTag()` | `history.test.ts` — "listDefinitionFilesAtTag() (reads this repo's real git history, read-only)" | ✅ present |
| Build history info | history.ts | `deriveAndArchiveHistory()` (main orchestration, writes `old/releases/**`) | `history.test.ts` — "deriveAndArchiveHistory() (...; fs mocked so nothing is actually written)" | ✅ present |
| Find and set release dates | history.ts | `getReleaseTags()` | `history.test.ts` — "getReleaseTags() (reads this repo's real git tags, read-only)" | ✅ present |
| Find and set release dates | release-data.ts | `lastChangedRelease()` | `release-data.test.ts` — "lastChangedRelease()" | ✅ present |
| Find and set release dates | release-data.ts | `computeChanges()` | `release-data.test.ts` — "computeChanges()" (new/moved/deprecated classification, sorting; skips the current release's own tag) | ✅ present |
| Build app release data | release-data.ts | `buildEntry()` | `release-data.test.ts` — "buildEntry() - one reference per quadrant/ring, plus deprecated" + tests for `recommendation` fallback, `since`, `related` | ✅ present |
| Build app release data | release-data.ts | `resolveRelated()` | `release-data.test.ts` — "resolveRelated()" | ✅ present |
| Build app release data | release-data.ts | `writeReleaseData()` (writes `radar/data.json`) | `release-data.test.ts` — "writeReleaseData()" | ✅ present |
| Build app release data | release-data.ts | `deriveAndArchiveReleaseData()` (writes `radar/releases/**`) | `release-data.test.ts` — "deriveAndArchiveReleaseData() (...; fs mocked so nothing is actually written)" | ✅ present |

---

## Vue app (`app/`)

| Use case | Area/File | Kind of test | Status |
|---|---|---|---|
| Open app | `App.vue`: loading data, release list, version, load error | Component (`App.test.ts`) | ✅ present |
| Open app | `radarLayout.ts` | Unit (`radarLayout.test.ts`) | ✅ present |
| Open app | `ringColors.ts`, `trendIcons.ts` (constants only) | Unit | ❌ missing |
| Open app | `RingPill.vue` | Component (`RingPill.test.ts`) | ✅ present |
| Open app | `RadarPage.vue`: blips, numbering, tile counts, fullscreen, jump to list | Component (`RadarPage.test.ts`) | ✅ present |
| Open app | Golden path: radar overview renders all entries/quadrants/rings; fullscreen; List tab | E2E (`radar.spec.ts`) | ✅ present |
| Filter technologies | `RadarPage.vue`: quadrant, ring and trend filters, search, sorting | Component (`RadarPage.test.ts`) | ✅ present |
| Filter technologies | Golden path: filtering by quadrant/ring, searching | E2E (`radar.spec.ts`) | ✅ present |
| Find a technology / view technology details | `sanitize.ts` | Unit (`sanitize.test.ts`) | ✅ present |
| Find a technology / view technology details | `DetailPage.vue`: ring history, links | Component (`DetailPage.test.ts`) | ✅ present |
| Find a technology / view technology details | `App.vue`: deep link, unknown id | Component (`App.test.ts`) | ✅ present |
| Find a technology / view technology details | `RadarPage.vue`: selection, tooltip, opening | Component (`RadarPage.test.ts`) | ✅ present |
| Find a technology / view technology details | Golden path: list or blip → detail page, reload, back, deep link, show on radar | E2E (`radar.spec.ts`) | ✅ present |
| View changes and past releases | `ChangesPage.vue`: comparing releases, filter, load error | Component (`ChangesPage.test.ts`) | ✅ present |
| View changes and past releases | Golden path: Changes tab; release selector loads an archived release (`radar/releases/<version>/data.json`) | E2E (`radar.spec.ts`) | ✅ present |
| View deprecated technologies | `DeprecatedPage.vue` | Component (`DeprecatedPage.test.ts`) | ✅ present |
| View deprecated technologies | Golden path: Deprecated tile → page | E2E (`radar.spec.ts`) | ✅ present |
| Get info about the app | `AboutPage.vue` | Component | ❌ missing |
| Get info about the app | `PrivacyPage.vue` | Component | ❌ missing |
| Get info about the app | Golden path: visiting the About page / Privacy page, version in the info dialog | E2E (`radar.spec.ts`) | ✅ present |
| (test infrastructure, no specific use case) | Test tooling: Vitest + `@vue/test-utils` | Setup | ✅ present |
| (test infrastructure, no specific use case) | Test tooling: Playwright (`app/playwright.config.ts`, `npm run test:e2e`) | Setup | ✅ present |

---

## Linting

| Area | Covered by script | Status |
|---|---|---|
| `*.ts` in the root, `test/**/*.ts` | `npm run lint:ts` (types: `npm run typecheck`) | ✅ present |
| `definitions/**/*.toml` | `npm run lint:toml` | ✅ present |
| `old/**/*.html` (legacy site) | `npm run lint:html` | ✅ present |
| `app/src/**`, `app/test/**`, `app/e2e/**` | — (type-checked by `vue-tsc`, but no ESLint configuration for `app/`) | ❌ missing |
| `mcp/src/**/*.ts` | — | ❌ missing (no ESLint configuration for `mcp/`) |

---

## Other / cross-cutting gaps

| Topic | Status/Description |
|---|---|
| MCP server tests (`mcp/src/format.ts`, `data.ts`, `tools/getTechnology.ts`, `tools/listTechnologies.ts`, `tools/getChanges.ts`, `index.ts`) | ❌ missing — no test framework set up in `mcp/package.json` |
| CI runs lint, type check, all test suites and the app and MCP server builds | ✅ present — `.github/workflows/ci.yml` |
| `index.ts` integration test | ✅ present (see the Conversion table) |
| Coverage reporting for `app/` and `mcp/` | ❌ missing — `c8` only runs against the pipeline tests |
