---
name: ui-review
description: Use before and after changing any screen, chart or copy in this app. The design system, the accessibility bar and the chart rules this app holds itself to, and how to check both layouts.
---

# Reviewing a screen

SPEC §6 is the design system. `DESIGN.md` has the tokens. Check each of these.

## Design

- Dark-first: graphite and vellum, with dark green `#1E5B3E` as the only
  accent, used sparingly and never as a large fill. Never blue or purple.
- Barlow Condensed for section headers, IBM Plex Mono for data and figures,
  the system font for UI text.
- Two designed layouts, neither a fallback: iOS patterns below 1024px, macOS
  and iPadOS patterns at 1024px and up.
- No side-stripe borders, no gradient text, no decorative glass, no card inside
  a card.
- Copy is terse and imperative, in the Manual's vocabulary. Empty states say
  what to do; they never apologise.

## Accessibility (WCAG 2.1 AA)

- Body text at least 4.5:1 against its surface, large text 3:1, and lines,
  marks and control borders 3:1.
- Every touch target at least 44 × 44px.
- A label on every input; name, role and value on every control.
- Everything reachable by keyboard, with a visible focus.
- Motion respects `prefers-reduced-motion`.

## Charts

- One y-axis, never two. Two measures on different scales need two charts.
- Colour by the data's job: identity, magnitude (one hue, light to dark),
  polarity (two hues and a grey midpoint), or status (with an icon and a
  label, never colour alone). Never cycle hues.
- A legend for two or more series, direct labels for up to four, and a table
  view.
- Text wears text colours, never the series colour.

## Check it

Run `SMOKE_SHOTS=<folder outside the repo> npm run verify`. It saves a
screenshot of every route at 375px and 1440px. Look at the screens you
changed, at both widths, before calling the work done.
