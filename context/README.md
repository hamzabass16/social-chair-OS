# context/ — the example Drive folder

This folder mirrors the Social Chair's Google Drive folder, so the repo builds and runs without Drive access. **As shipped, every file here is an invented example.** Replace each with your chapter's own document, keeping the headings, tables and labelled lines the app reads. Where this mirror and Drive disagree, Drive wins.

## Contents

| File | Notes |
| :-- | :-- |
| `the-manual.md` | The Social Chair's Manual. Primary specification. The app parses its calendar, job tables, tariff, risk calls, Footprints and Change Log. |
| `beverage-management.md` | Batch maths, prices and procurement. `npm run check:beverage` fails if its figures and the app's maths disagree. |
| `parties-job-list.md` | Party post structure; a blank per-event template in Drive. |
| `darties-job-list.md` | Darty post structure. |
| `the-greens.md` | The AP password pool. The app draws AP passwords from this file. |
| `ap-invitations.md` | AP Invitations form fields, read from the responses sheet. |
| `guestlists/*.csv` | Synthetic guest list exports, one per past event, plus a summary. Every name and email is generated. |
| `ticketing-integration.md` | *(written for the app, not mirrored)* The brief for wiring in a ticketing system. |

## Not mirrored

- **Equipment and stock** are kept in the app, not in Drive. The offline copy is the equipment and stock report the chair uploads to the Equipment & Stock Reports folder after every party.
- **Google Forms** (the guest list form and the AP form) cannot be exported through the Drive API. Their fields are the CSV headers.

## Guest list data notes

- Invite counts are **headcount** (guys + girls per submission), not row counts.
- Approval marks are deliberately inconsistent (`Manual Approval`, `Approval Type`, or blank), as real sheets drift. The importer handles all three.
- The data includes junk on purpose: test rows, malformed emails, annotated names. It exercises the importer's clean-up.
- Pricing follows the Manual's tariff: girls $5, guys $15.
