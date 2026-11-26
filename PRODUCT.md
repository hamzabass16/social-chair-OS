# Product

## Register

product

## Users

One to three operator accounts, ever. Primarily the chapter's current Social Chair, plus past chairs with read-only access during handover. The chair uses this on a phone, one-handed, often at night in a dark, loud, crowded house — and on a laptop during the two-week planning runway. Brothers (~30-40) never log in; they are roster records, and information reaches them through a Messenger text export.

## Product Purpose

Centralise the Social Chair role's entire operating system — currently a 50-page Google Doc, four Docs of tables, Google Forms, response spreadsheets, and a Messenger chat — and automate every task that is not a subjective judgment call. The chair decides themes, pricing, and who works which post; the app does everything else: the T−14 timeline, the job roster and its export, guest list triage, invite forecasting, beverage maths, equipment pull lists, the pre-doors safety checklist, and analytics. Success: the role survives handover to future chairs without institutional knowledge loss, and the approval rate (the role's largest known inefficiency) visibly improves.

## Brand Personality

Institutional, operational, serious. A hundred-year-old institution's field tool, not a party app. The interface speaks the Manual's own vocabulary (T−14, Br. Risk, AP, relief runner) in terse imperative copy: "Doors in 4h 12m." "3 posts unfilled." No exclamation marks, no encouragement, no apology.

## Anti-references

- Neon or gradient party aesthetics; purple-to-blue SaaS gradients
- Default shadcn appearance; generic AI-dashboard look
- Glassmorphism beyond a single translucent nav bar
- Stock photography, emoji as interface icons, rounded-everything
- Startup-dashboard cheerfulness in copy or colour

## Design Principles

1. **Institutional iOS.** iOS structural grammar (tab bar, grouped inset lists, bottom sheets, large titles) carrying the drafting-drawing language of the house floor plans (vellum on graphite, condensed uppercase labels, title-block metadata).
2. **Dark-first, one hand, 9:45 PM.** Dark mode is the primary theme; light is derived. Body text 17px. Touch targets sized for a phone held one-handed in a dark house.
3. **The Manual's voice or nothing.** Someone who knows the document recognises every word in the interface.
4. **Status is information, not spectacle.** Desaturated status colours; this app tells you when an exit route is blocked and must not look like a game.
5. **Nothing decorative.** One card per open item; empty states instruct ("No brothers on roster. Add them in More → Brothers.").

## Accessibility & Inclusion

Respect `prefers-reduced-motion` everywhere. Body text ≥4.5:1 contrast against surfaces in both themes. Haptics (`navigator.vibrate(10)`) as reinforcement, never the only feedback channel. Standard affordances; no invented controls.
