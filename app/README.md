# SDTR front end

The radar's web app: Vue 3 + TypeScript + Vite, with native UI5 Web Components (Fiori
Horizon theme, built in by default) and D3 for the radar chart. See
[design/DESIGN.md](../design/DESIGN.md) for the screens it implements.

It contains the Radar, Detail, Deprecated, Changes, About and Privacy Policy
pages, plus a release selector to view an archived release. `src/App.vue` is
the root component (routing, data loading, header), the pages live in
`src/components/`. The types of the radar data are shared with the
conversion pipeline in [types.d.ts](../types.d.ts).

## Requirements

- Node.js 24 LTS (Node 24 or newer, see `engines` in `package.json`; `.nvmrc`
  in the repo root selects it for nvm/fnm).
- Dependencies installed: `npm i` in the repo root also installs the ones in
  `app/`. After changing them, run `npm i` in `app/` to update its lockfile.
- The radar data. The app fetches `radar/data.json` and `radar/releases/**`,
  which `npm run conv` in the repo root generates from `definitions/`.

## Commands

Run these inside `app/`:

```sh
npm run dev       # dev server with hot module replacement
npm run build     # type check, then production build -> ../radar (static files)
npm run preview   # serve the production build in ../radar
npm run typecheck # vue-tsc, without building
npm test          # Vitest unit and component tests in test/
npm run test:e2e  # Playwright browser tests in e2e/, against the build in ../radar
npm run docs      # API docs -> ../radar/qa/api
```

In the repo root, `npm run dev` runs the conversion first and then starts the
dev server. `npm run start` lints, tests, converts, builds and then opens the
preview.

## Browser tests

The tests in `e2e/` run against the preview of the built app, so convert and
build first - `npm run test:e2e` in the repo root does all three steps. Install
the browser once with `npx playwright install chromium`. The tests derive what
they expect from `radar/data.json`, so content changes don't break them. CI and
the deploy workflow run them; if the build used `RADAR_BASE_PATH`, set it for
the tests too.

## Dev server and preview

The dev server serves the app and the generated JSON files from `../radar/`
(see `vite.config.ts`). It does not serve the legacy site (`radar/old/`) or the
QA reports (`radar/qa/`). Changes to `definitions/` show up after another
`npm run conv` and a page reload.

The preview serves everything in `../radar/` as built. It has no live reload,
so rebuild and reload the page after a change.

## Build output

The build writes `index.html`, `assets/` and a `404.html` copy of `index.html`
(the single-page-app fallback on GitHub Pages) straight into `../radar/`, next
to the JSON files. It does not empty that directory first.

The app is built to be served from `/`. To serve it from a subpath, set
`RADAR_BASE_PATH`, as the deploy workflow does with `/<repository>/`.
