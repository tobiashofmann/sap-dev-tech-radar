# npm script to delete all generated artifacts of the tech radar repository

<!-- canvas-meta: branch=feature/npm-clean; lang=en; phase=ongoing; created=2026-11-30; updated=2026-11-30 -->

![Action Canvas](feature-npm-clean.svg)

## Measure
- npm run clean

## Description
- Add `npm run clean`, which deletes everything the build, the tests and the QA reports generate.
- Tracked files and installed dependencies (`node_modules`) stay untouched.
- Goal: reach a clean starting state with one command on every operating system.

## Background
- Release archives are never rewritten; after a pipeline change they only regenerate once deleted.
- Old bundle files and detail pages of removed technologies stay on disk.
- There is no simple way to rebuild from scratch, e.g. before a release or when debugging.

## Added Value
- One command replaces deleting several folders by hand.
- Rebuilt output contains nothing left over from earlier runs.

## Stakeholders
- Involved: repository owner (reviews and merges)
- Affected: contributors who build locally; users of the MCP server until it is rebuilt

## IT
- Node.js 24 script `clean.ts`, run by npm; no new dependency
- `node:test` for the script's tests

## Critical Success Factors
- Only generated paths are deleted, from an explicit list.
- Dependencies and local editor folders survive, although git ignores them too.
- Everything deleted can be generated again (release archives need the git tags).

## Resources
- Staff: AI implementation, a few minutes of owner review (Assumption)
- Costs: none
- Access: repository write access

## Implementation
- Time Horizon: 1/5 – one script, its test and a few documentation lines
- Complexity: 1/5 – deleting a fixed list of paths
- Cost: 1/5 – no licenses or infrastructure
- Risk: 2/5 – deletes files; guarded, tested, rebuild verified

## Required Activities for Implementation
- [x] Write `clean.ts` with tests and the npm script — AI — next step
- [x] Check in a scratch clone that all output can be rebuilt — AI — next step
- [x] Document the command — AI — next step
- [ ] Review the change — Requester — before merging
