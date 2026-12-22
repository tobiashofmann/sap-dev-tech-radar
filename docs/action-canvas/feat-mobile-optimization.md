# Mobile-friendly layout of the SAP Development Tech Radar for smartphone users

<!-- canvas-meta: branch=feat/mobile-optimization; lang=en; phase=ongoing; created=2026-12-22; updated=2026-12-22 -->

![Action Canvas](feat-mobile-optimization.png)

## Measure
- Mobile-friendly tech radar

## Description
- Adapt the layout of every page of the new app to smartphone screens in portrait and landscape (up to 743px wide, below the smallest iPad).
- Tables become stacked rows on phones, so every column stays visible without side scrolling.
- Tablet and desktop layouts stay unchanged.
- Goal: no horizontal scrolling on a phone, with the same information as on desktop.

## Background
- Links to the radar are often opened on a smartphone.
- There the layout breaks: the header, the tables and the detail page are wider than the screen.
- Users must scroll sideways, and the detail page shows one word per line.

## Added Value
- Radar links shared to phones are readable without zooming or sideways scrolling.
- Phones show the same information as desktop; table rows become small cards.
- Blips are easier to tap; the tooltip stays on screen.
- Tablet and desktop fix: long reference link names no longer run off the card.

## Stakeholders
- Involved: repository owner (reviews and merges)
- Affected: everyone who opens the radar on a smartphone

## IT
- Vue 3 + UI5 Web Components app in `app/` (CSS media queries only)
- Playwright browser tests in `app/e2e/` with a phone viewport

## Critical Success Factors
- Tablet and desktop unchanged (screenshots identical), except the reference-link fix.
- No page is wider than a phone screen, checked from 320px to 743px.
- No information is dropped on phones.

## Resources
- Staff: AI implementation, owner review on a real phone
- Costs: none
- Access: repository write access

## Implementation
- Time Horizon: 1/5 – CSS changes in the app's pages plus one browser test
- Complexity: 2/5 – web components and tables need care on narrow screens
- Cost: 1/5 – no licenses or infrastructure
- Risk: 2/5 – desktop/tablet must not change; checked by screenshot diff

## Required Activities for Implementation
- [x] Measure where the layout breaks at phone width — AI — next step
- [x] Phone layout for header, radar, list, detail, changes, deprecated, dialogs — AI — next step
- [x] Browser test: no horizontal scrolling at phone width — AI — next step
- [x] Compare tablet/desktop screenshots before and after — AI — next step
- [ ] Review on a real smartphone — _open_ — before merging

## Open Points
- Who reviews the change on a real smartphone?
- The legacy site under `/old/` is out of scope; should it get a mobile layout later?
