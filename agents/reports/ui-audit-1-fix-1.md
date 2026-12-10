# UI audit 1, fix round 1

Agent: `ui`. Date: 10 Dec 2026. Standard: `agents/specs/ui-consistency.md` (D-311).
Scope: the five high findings of `agents/reports/ui-audit-1.md`, findings UI-001 to UI-005, tasks
T-020 to T-024. No medium or low finding was touched, and no page was restyled.

## What changed

| Finding | Fix | Where |
| --- | --- | --- |
| UI-001 | One centered `max-w-[90rem]` content column for every page on both faces | `components/shared/WorkspaceShell.tsx` |
| UI-002 | The shared table stacks below 1280 px, so no column is clipped from 768 to 1279 | `components/shared/DataTable.tsx` |
| UI-003 | `--text-xs` set to `0.75rem` in the theme block, so `text-xs` paints 12 px | `app/globals.css` |
| UI-004 | One `<main>` landmark around the page content of the shell | `components/shared/WorkspaceShell.tsx` |
| UI-005 | One 2.75rem box below 48rem for Astryx buttons outside a field, the rail rows, and every element that carries `.touch-target` | `app/globals.css` |

Supporting changes: `components/shared/ViewSwitcher.tsx` is new, because the calendar switch
and the pipeline switch were the same control written twice. `InfoPopover`, `HeaderUtilities`,
`BusinessSwitcher`, `ConnectionsSection`, the calendar page and `PipelineView` now carry the
shared class or use the shared switcher.

## How each one was proved

Every number below was read from the running app in this browser, with the dev accounts in
`.local/dev-accounts.md`.

- UI-001: at 2560 px the content column measures 1440 px and starts at x 691 (the rail is 260 px
  and the column is centered in what is left), with no horizontal page scroll. On
  `/admin/clients` the table frame is 1392 px, against 2234 px in the audit.
- UI-002: on `/admin/clients` at 768 px the table header is `display: none`, the table width
  equals the frame width and 0 elements sit past the frame edge; the columns read as labeled
  rows. The same holds at 1024 px. At 1280 px it is a real table again (1017 px in a 956 px
  frame, 61 px of scroll on the Astryx group, which carries `role="group"`,
  `aria-label="Table"` and `tabindex="0"`), and at 1440 px it fits (1114 px in 1116 px).
- UI-003: the dashboard page description computes to 12 px at 1440 and at 390. The token reads
  `0.75rem`.
- UI-004: `document.querySelectorAll("main").length` is 1 on `/dashboard`, `/contacts`,
  `/pipeline`, `/calendar`, `/settings` and `/admin/clients`, and the accessibility tree shows
  the `main` node with the page inside it.
- UI-005: at 390 px the bell, the settings link and the info button are 44 by 44, rail rows are
  44 tall, and `/settings` reports no visible control under 44 in either axis. At 768 px the
  same values hold. The pipeline and calendar switcher links are 44 tall at both widths.

## Screenshots, page and width

All in `agents/reports/ui-audit-1/fix-1/`.

- `dashboard-2560.png`: `/dashboard` at 2560, 1:1. The browser window is 1280 px wide, so the
  picture shows the left part of the page; it shows the empty band left of the centered column.
- `dashboard-1280.png`: `/dashboard` at 1280, the reference layout after the change.
- `admin-clients-2560.png`: `/admin/clients` at 2560, 1:1, left part only, same reason.
- `admin-clients-768.png`: `/admin/clients` at 768, the table as labeled rows, no clipped column.
- `settings-390.png`: `/settings` at 390, the phone layout with the drawer bar and 44 px controls.
- `contacts-390.png`: `/contacts` at 390, page description at 12 px and 44 px bell and settings.
- `pipeline-390.png`: `/pipeline` at 390, the 44 px view switcher.
- `pipeline-1280.png`: `/pipeline` at 1280, the shared switcher in place, layout unchanged.
- `calendar-1280.png`: `/calendar` at 1280, the same shared switcher.

## What could not be fixed this round

- Astryx fields stay 32 px tall on phones, and its checkbox stays 24 by 24. Raising the field
  height inside `components/ui/Input.tsx` was tried and reverted: Astryx sets the height on the
  field wrapper, so a `min-height` on the inner control left a 44 px input inside a 32 px border.
  A correct fix is a field height decision for the design system, which is D-319's open point.
  The 24 px checkbox is above the 24 px minimum and Astryx gives it its own coarse-pointer band.
- The audit's medium findings UI-006 to UI-023 are untouched: the duplicate `Open navigation`
  control, the info button inside card bodies, the unlabeled search fields, the module stat
  strip, the audit log frame, the two empty states on one page, the legend wrap, the heading
  order on `/pipeline`, the mobile filter panel, the support toolbar grid, the amber notice on
  `/booking`, the header utilities row, the checkbox row, and the px sweep.

## New defect found, not fixed

Corrected on 10 Dec 2026 in round 2: this section was wrong. The login form does submit from a
real mouse click and from Enter. Both were proved in a headless Edge driven through the DevTools
protocol, and Settings, Save settings, also sends its POST and shows its success toast from a
real click. The round 1 observation came from the browser panel being hidden, which drops
pointer and key input, from a click that landed before the form hydrated on a cold dev compile,
and from a key dispatch that sent `rawKeyDown` instead of `keyDown`. No app code changed for it.
See `agents/reports/ui-audit-1-fix-2.md` and the Corrections section of `DECISIONS.md`.

Sign-in for this round's checks was done through `requestSubmit()`, which is why the wrong
reading was not caught here.

## Duplication found and removed

- The calendar Month and Week switch and the pipeline Board, List and Archived switch were the
  same control in two files. They are now `components/shared/ViewSwitcher.tsx`.

## Shared parts created or changed

- New: `components/shared/ViewSwitcher.tsx`.
- Changed: `WorkspaceShell` (one `main`, one measure), `DataTable` (stack point), `InfoPopover`,
  `HeaderUtilities` and `BusinessSwitcher` (touch class), `ConnectionsSection` (touch class),
  `app/globals.css` (`--text-xs`, the touch rule and the `.touch-target` utility).

## New px values

- None. Every size, spacing and breakpoint added this round is in `rem`. The only px left are
  the ones already in the repo.

## Checks

- `npm run typecheck`: exit 0.
- `npm run build`: exit 0.
- `npm run test:rls`: RESULT PASS.
- `npx astryx doctor`: not run, because no Astryx component was edited.

## Decisions

Added D-316 (small type step), D-317 (content container and `main` landmark), D-318 (table stack
point), D-319 (touch boxes) and D-320 (one shared view switcher). All five are `pending riv`, and
each entry names the exact thing the owner must approve.
