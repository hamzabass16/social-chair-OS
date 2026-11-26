# Design

## Theme

**Institutional iOS.** iOS structural patterns and interaction grammar carrying the drafting-drawing visual language of the house floor plans in `public/floorplans/`. Dark is the primary theme; light is derived from it, not the other way around. The app is used at 9:45 PM in a dark house on a phone held in one hand.

Deep graphite rather than pure black — pure black crushes depth on OLED and looks cheap.

## Color

Chapter colours are dark green, black, and white. Black and white are carried by the graphite and vellum neutrals, so **green is the only chromatic identity in the interface** and is used sparingly: primary actions, active tab, selected state, brand marks. Never as a large fill.

### Dark (primary)

| Token | Value | Role |
| :-- | :-- | :-- |
| `--bg` | `#16181C` | app background |
| `--surface` | `#1E2126` | cards, sheets, elevated |
| `--surface-2` | `#262A31` | raised within a card |
| `--hairline` | `#2F343C` | dividers, borders |
| `--text` | `#F2F0EA` | primary (vellum, from the floor plans) |
| `--text-secondary` | `#9A9AA3` | labels, metadata |
| `--text-tertiary` | `#6B6B74` | disabled, timestamps |
| `--accent` | `#1E5B3E` | primary actions, active states |
| `--accent-pressed` | `#17482F` | pressed |
| `--accent-subtle` | `#1E5B3E1A` | selected row backgrounds |
| `--ok` | `#4A8F6B` | complete, filled, on pace |
| `--warn` | `#C9922E` | behind, attention |
| `--danger` | `#C4553F` | overdue, hard deadline missed, over capacity |
| `--info` | `#4A7290` | informational |

`--ok` is deliberately a lighter, distinct green from `--accent` so "complete" never reads as "selected". Keep the two separable at a glance.

Status colours stay desaturated. This app tells you when an exit route is blocked; it should not look like a game.

**Never** default to blue or purple anywhere.

### Light (derived)

Vellum ground (`#F2F0EA`) against graphite ink (`#16181C`), with the same accent and status hues darkened for contrast on light surfaces. Light is a courtesy, not the design target.

## Typography

Three faces, each with one job:

- **UI text** — system stack: `-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`. On iPhone this renders as real SF Pro, which is why it feels native and why no webfont substitute is as good.
- **Data and metadata** — `"IBM Plex Mono"`. Timestamps, counts, T−offsets, prices, IDs, ABV figures. Carries the title-block language from the floor plans into the app.
- **Section headers** — `"Barlow Condensed"`, uppercase, tracked out. Matches the labels on the floor plans; reads institutional.

Scale: iOS large titles 34px bold collapsing to 17px in the nav bar on scroll. Section headers 13px uppercase tracked. Body 17px (iOS standard, larger than most web apps — keep it).

Fixed rem scale, not fluid clamps. Product UI is viewed at consistent DPI.

## Layout

- **Bottom tab bar on mobile.** Five tabs: Dashboard, Timeline, Roster, Guests, More.
- **Grouped inset lists** for detail and settings screens: rounded 12px cards containing rows separated by inset hairlines. The iOS Settings pattern, and the right shape for most of this app's content.
- **Bottom sheets** for pickers. Tap a job post, a sheet slides up with the brother list. Never a centred desktop modal on mobile.
- **Swipe actions** on list rows: right to approve, left to reject.
- **Segmented controls** for binary switches (Party / Darty, Shift 1 / Shift 2).
- **Switches, not checkboxes**, for settings.
- **8pt spacing grid** throughout.

## Components

Icons: `lucide-react`, the closest available match to SF Symbols. **Never emoji as interface icons.**

Every interactive component ships with default, hover, focus, active, disabled, loading, and error states. Empty states instruct rather than apologise: "No brothers on roster. Add them in More → Brothers."

## Motion

Spring physics, 200–300ms. Sheets slide from the bottom with a slight overshoot. Rows settle rather than snap. Haptic feedback via `navigator.vibrate(10)` on assignment, approval, and checklist completion. `prefers-reduced-motion` respected everywhere — reduced motion gets a crossfade or an instant transition, never a broken reveal.

## Copy

Terse, imperative, operational. Matches the Manual.

- Yes: "Doors in 4h 12m." "3 posts unfilled." "Egress check not complete."
- No: "You're almost ready!" "Great work!" "Oops, something went wrong."

Use the Manual's own vocabulary: Phase 0–3, T−14, Br. Risk, relief runner, AP. Someone who knows the document should recognise every word in the interface.

## Explicitly avoid

Neon or gradient party aesthetics. Glassmorphism beyond the single translucent nav bar. Purple-to-blue SaaS gradients. Default shadcn appearance. Stock photography. Rounded-everything. Anything that would look at home in a generic AI-generated dashboard.
