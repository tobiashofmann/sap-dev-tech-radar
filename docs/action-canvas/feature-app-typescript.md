# Rewrite the Vue app and the conversion pipeline of the tech radar in TypeScript

<!-- canvas-meta: branch=feature/app-typescript; lang=en; phase=plan; created=2026-11-30; updated=2026-11-30 -->

![Action Canvas](feature-app-typescript.svg)

## Measure
- Move app and pipeline to TypeScript

## Description
- Convert the Vue app in `app/` from JavaScript to TypeScript.
- Convert the conversion pipeline (`index`, `convert`, `history`, `release-data`, `sbom`, `publish-old`) and its tests to TypeScript.
- Add TypeScript tests for the app and adapt CI, tooling and documentation.
- Goal: one typed code base with unchanged behaviour of the website and the generated files.

## Background
- The shape of the radar data is only implied: errors in it show up late, in the browser.
- Untyped code is harder to understand and change, especially for new contributors.
- The MCP server in `mcp/` is already written in TypeScript; the rest of the stack differs.

## Added Value
- Type errors fail the build and CI instead of reaching the website.
- The data shape written by the pipeline and read by the app is defined once.
- The app gets its first automated tests.

## Stakeholders
- Involved: repository owner (reviews, merges, tags releases)
- Affected: contributors to code; content contributors run the same `npm` commands as before

## IT
- Node.js 24 built-in type stripping runs the pipeline without a build step
- TypeScript, `vue-tsc`, Vite 8, Vue 3 in `app/`
- `node:test` with `c8` (pipeline), Vitest (app)
- GitHub Actions `ci.yml` and `techradar.yml`; TypeDoc replaces JSDoc

## Critical Success Factors
- Generated files and rendered pages are identical to the JavaScript version.
- Existing tests keep passing without weaker assertions or lower coverage.
- All tools support the chosen TypeScript version (TypeScript 7 is not yet supported by all).

## Resources
- Staff: AI implementation, about 0.5 person-days for owner review (Assumption)
- Costs: none (open-source packages, GitHub-hosted runners)
- Access: repository write access; npm registry

## Implementation
- Time Horizon: 1/5 – one working session plus review
- Complexity: 3/5 – about 20 source and test files, new tool chain
- Cost: 1/5 – no licenses or infrastructure
- Risk: 2/5 – behaviour compared against a baseline; first deploy unproven

## Required Activities for Implementation
- [ ] Set up TypeScript tool chain; convert pipeline and tests — AI — next step
- [ ] Convert the Vue app and type-check it in the build — AI — next step
- [ ] Add app tests; update CI, QA reports and documentation — AI — next step
- [ ] Review the changes and check CI on the pull request — Requester — before merging
- [ ] Check the first Pages deploy after the next release — Requester — before go-live

## Open Points
- `mcp/src/types.ts` still mirrors the data shape by hand; should it use the shared types later?
