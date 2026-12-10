# T-002, px values that should be rem

Task: `T-002` in `agents/tasks.md` (agent `ui`). This is a read-only report.
I changed no component, no style and no token. I did not restyle a page.

## How I scanned

- Search: `code_search` for `[0-9]px` in `app/`, `components/`, `lib/`, `features/`,
  `scripts/`, `tests/` and the repo root, in `.ts`, `.tsx`, `.css`, `.mjs`.
- Search: `matchMedia`, `@media`, `style={{`, `width={`, `height={`, `size={`,
  `viewBox`, `strokeWidth`.
- Files read: `app/globals.css`, `lib/themes.ts`, `components/shared/Modal.tsx`,
  `components/shared/Popover.tsx`, `components/shared/ToastStack.tsx`,
  `components/shared/DataTable.tsx`, `components/shared/RunLineChart.tsx`,
  `components/shared/WorkspaceShell.tsx`, `components/shared/HeaderUtilities.tsx`,
  `components/shared/NotificationsInbox.tsx`, `components/client/AppointmentMonth.tsx`,
  `components/shared/CountBadge.tsx`, `components/shared/ConfirmDialog.tsx`.
- Root is 16 px. `1rem = 16px`. So `620px = 38.75rem` and `768px = 48rem`.

## Counts

- px values that should be rem: **14** (2 layout values and 12 dialog or popover widths)
- px values that should stay px: **36** (listed in section 7)
- Design change at the default 16 px root: **none**. Every rem value below is
  the same length as the px value it replaces at a 16 px root. The design moves
  only when the reader sets a larger or smaller browser text size, which is the
  reason for the change.

## 1. Tokens and globals

| File:line | Value as written | What it styles | Use instead | Why rem |
| --- | --- | --- | --- | --- |
| (none) | - | - | - | - |

Result: `app/globals.css` holds no px value. It already uses rem for body text
(`0.875rem`), the focus ring (`0.125rem`) and the reduced-motion durations.
`lib/themes.ts` holds hex colours and `rgba()` only. `lib/**` holds no px value.
The 4 px radius is Astryx `--radius-inner` and it is third-party, not a value in
this repo.

The three px mentions in `app/globals.css` (lines 28 and 113) are comment text,
not values. See section 8.

## 2. Layout

| File:line | Value as written | What it styles | Use instead | Why rem |
| --- | --- | --- | --- | --- |
| `components/client/AppointmentMonth.tsx:39` | `(min-width: 768px)` | The `matchMedia` query that switches the month grid to the wide layout | `(min-width: 48rem)` | A breakpoint must follow the reader's text size. With px, a reader who raises the browser text size keeps the narrow layout and loses the grid. `rules.md` §5 Units asks for rem breakpoints. |
| `components/shared/NotificationsInbox.tsx:220` | `lg:grid-cols-[340px_minmax(0,1fr)]` | The list column of the notifications inbox at `lg` and wider | `lg:grid-cols-[21.25rem_minmax(0,1fr)]` | This is a column width, not a hairline. Its partner value on the same line, `calc(100vh-9rem)`, is already rem, so the same grid mixes two units. A larger text root must widen the list with its rows. |

I found no other px column, max-width, min-height or grid value. The toast deck
offset and the DataTable frame are treated in section 7, with a reason.

## 3. Typography

| File:line | Value as written | What it styles | Use instead | Why rem |
| --- | --- | --- | --- | --- |
| (none) | - | - | - | - |

Result: no type size, line height or tracking uses px. The smallest sizes are
already rem, for example `text-[0.6875rem]` (11 px) in `WorkspaceShell.tsx`,
`RunLineChart.tsx` and the admin table, and `text-[0.8125rem]` (13 px) in
`ToastStack.tsx`. The two px figures in `WorkspaceShell.tsx` (lines 277 and 279)
are comment text about the Astryx 14 px and 16 px steps. They are not values.

## 4. Spacing

| File:line | Value as written | What it styles | Use instead | Why rem |
| --- | --- | --- | --- | --- |
| (none) | - | - | - | - |

Result: padding, gap and margin use the Tailwind steps and `var(--spacing-*)`,
which are rem. The one px spacing pattern, the negative pull in
`WorkspaceShell.tsx:369`, uses `-mx-[var(--spacing-2)]`, so it is rem.

## 5. Components, dialog and popover width

`components/shared/Modal.tsx` passes `width` to Astryx `Dialog`, and Astryx
documents `width` as `number | string`, "in pixels or any CSS value". A bare
number is px. `components/shared/Popover.tsx` writes `width` straight into an
inline style, and a number there is px too. These are the largest group.

| File:line | Value as written | What it styles | Use instead | Why rem |
| --- | --- | --- | --- | --- |
| `components/shared/ConfirmDialog.tsx:40` | `width={400}` | Width of every confirm dialog | `width="25rem"` | A dialog width is a size, not a physical pixel. At a larger text size the panel must grow, or its text has to squeeze. |
| `components/shared/WorkspaceShell.tsx:200` | `width={300}` | Width of the account menu popover | `width="18.75rem"` | Same reason. The menu holds a label, a switch and a select, so its text must be able to grow. |
| `components/shared/HeaderUtilities.tsx:49` | `width={320}` | Width of the notifications popover in the page bar | `width="20rem"` | Same reason. |
| `components/shared/NotificationsInbox.tsx:310` | `width={208}` | Width of the per-row actions popover | `width="13rem"` | Same reason. A fixed 208 px cuts a long action label at a large text size. |
| `components/client/AppointmentMonth.tsx:197` | `width={320}` | Width of the day booking popover in the month grid | `width="20rem"` | Same reason. |
| `components/client/OpportunityDialog.tsx:187` | `width={620}` | Width of the opportunity form dialog | `width="38.75rem"` | Same reason. This is a form, so its fields must widen with their labels. |
| `components/client/ManagePipelinesDialog.tsx:75` | `width={760}` | Width of the pipeline manager dialog | `width="47.5rem"` | Same reason. It is the widest dialog in the app. |
| `components/client/BookingSettingsPanel.tsx:69` | `width={680}` | Width of the booking settings dialog | `width="42.5rem"` | Same reason. |
| `components/admin/clients/AdminActionsCard.tsx:377` | `width={520}` | Width of the admin actions dialog | `width="32.5rem"` | Same reason. |
| `components/admin/clients/admin-actions/ExportDataDialog.tsx:51` | `width={520}` | Width of the export dialog | `width="32.5rem"` | Same reason. |
| `components/admin/clients/admin-actions/ImportContactsDialog.tsx:166` | `width={620}` | Width of the import dialog | `width="38.75rem"` | Same reason. |
| `components/admin/clients/admin-actions/MergeContactsDialog.tsx:72` | `width={620}` | Width of the merge dialog | `width="38.75rem"` | Same reason. |

The two shared wrappers take a number only:

- `components/shared/Modal.tsx:27` declares `width?: number;`
- `components/shared/Popover.tsx:44` declares `width?: number;`

So a rem value needs a small type change first: `width?: number | string;` in
both files, and the same on any prop that forwards them. That is a shared part,
not a page, and it is the one edit that unblocks the twelve rows above. Astryx
`Dialog` already accepts the string. `Popover` writes it into `style.width`,
which accepts it too.

## 6. One-off pages

| File:line | Value as written | What it styles | Use instead | Why rem |
| --- | --- | --- | --- | --- |
| (none) | - | - | - | - |

Result: I found no px size, spacing or width in `app/**` outside the shared
parts above. The logo sizes in `app/preview/[slug]/page.tsx:89-90` and
`app/(admin)/admin/clients/page.tsx:150-151` are image attributes, not layout.
They are in section 7, and the rendered size comes from `h-12 w-12` and
`h-8 w-8`, which are rem.

## 7. px values that should stay px

| File:line | Value | What it is | Why it stays px |
| --- | --- | --- | --- |
| `components/shared/DataTable.tsx:32-35` | `"0px"` x4 | Zeroes the Astryx container padding so the table does not bleed past its frame | It is zero. Zero has no length, so rem gains nothing. |
| `components/shared/ToastStack.tsx:8` | `COLLAPSED_STEP = 10` | The 10 px peek between collapsed toast cards | `pr-axis-crm-toast-notification-spec.md` and `rules.md` §13 set the deck in px (16 px edge, 10 px step). The card heights beside it come from `ResizeObserver`, which reports CSS px. A rem step would not match the measured heights. |
| `components/shared/ToastStack.tsx:10` | `EXPANDED_GAP = 8` | The 8 px gap between expanded toasts | Same reason. It sits between measured card heights. |
| `components/shared/ToastStack.tsx:14` | `ESTIMATED_CARD_HEIGHT = 68` | Fallback height before the first measure | It stands in for a measured height in px. It is a measurement, not a style. |
| `components/shared/ToastStack.tsx:161` | `"24px"`, `"0px"`, `${top}px` | The exit slide and the stacked offset of each card | `top` is computed from measured heights in px. The exit offset matches that geometry. Converting one and not the other would mix units in one transform. |
| `components/shared/Popover.tsx:148` | `position?.top`, `position?.left`, `-1000` | Places the panel at its trigger | The numbers come from `getBoundingClientRect()`, which reports CSS px. They are geometry, not style. |
| `components/shared/RunLineChart.tsx:7-9` | `WIDTH = 240`, `HEIGHT = 56`, `PADDING = 4` | The SVG `viewBox` | `viewBox` numbers are user units, not CSS length. The chart scales through `width: 100%`. |
| `components/shared/RunLineChart.tsx:129,165,181` | `strokeWidth={1.5}`, `1.5`, `1` | The run lines and the dotted level lines | SVG stroke units inside the viewBox. |
| `components/shared/ToastStack.tsx:220` | `size={16}`, `strokeWidth={2}` | The toast type icon | An icon is drawn on a fixed 24 unit grid. Size is in SVG units. |
| `components/shared/OptimisticSwitch.tsx:51` | `size={10}`, `strokeWidth={3}` | The check mark inside the switch | Same reason. |
| `components/admin/clients/AdminActionsCard.tsx:450`, `components/admin/clients/admin-actions/ActionPanel.tsx:26` | `strokeWidth={1.75}` | Icon stroke weight | Icon geometry. |
| `components/auth/AuthShell.tsx:21` | `strokeWidth={0.5}` | The decorative line pattern | SVG geometry. |
| `app/preview/[slug]/page.tsx:89-90` | `width={48}`, `height={48}` | The logo image attributes | Image attributes are intrinsic pixel size. The rendered size is `h-12 w-12`, which is rem. |
| `components/client-preview/ClientPreviewFrame.tsx:25-26`, `components/client-preview/ClientPreview.tsx:116-117`, `components/booking/BookingForm.tsx:499-500` | `width={48}`, `height={48}` | The logo image attributes | Same reason. |
| `app/(admin)/admin/clients/page.tsx:150-151` | `width={32}`, `height={32}` | The table row logo attributes | Same reason. The rendered size is `h-8 w-8`. |

Count: 36 values stay px: 4 zero values, 6 toast deck values, 3 popover
geometry values, 6 chart geometry values, 7 icon values, 10 image attributes.

## 8. Comment text that mentions px

These are words, not values. No change is needed for the unit rule. Check them
in the same change if the value they describe moves.

- `app/globals.css:28`, "Astryx --radius-inner, 4px". This describes Astryx.
- `app/globals.css:113`, "1.5px above". This is a measurement in a root-cause note.
- `components/shared/WorkspaceShell.tsx:277,279`, "14px" and "16px". Astryx steps.
- `components/shared/WorkspaceShell.tsx:369`, "8px inline padding". Astryx padding.
- `components/shared/CountBadge.tsx:6`, "moves up 1px". The code is already
  `translate-y-[-0.0625rem]`. The comment is stale in unit, not in meaning.

## 9. Where a rem change could alter the design

At the default 16 px root, no row in section 2 or section 5 changes the design.
Check these two points before the owner approves the change:

1. `AppointmentMonth.tsx:39`. The month grid switches layout at 768 px today. At
   `48rem`, a reader with a 20 px root switches at 960 px, so a 900 px window
   shows the narrow layout. This is the wanted behavior, but it is a visible
   change for that reader and the owner must agree to it.
2. The dialog widths in section 5. A reader with a 24 px root gets a 930 px wide
   merge dialog instead of 620 px. On a small laptop that can exceed the
   viewport. Astryx Dialog should clamp to the viewport, but I did not test it.
   The owner should decide whether the wrapper adds a `max-width` such as
   `calc(100vw - 2rem)` at the same time.

## 10. What the owner must do

- Widen `width?: number` to `width?: number | string` in
  `components/shared/Modal.tsx:27` and `components/shared/Popover.tsx:44`
  before any dialog or popover width can take a rem value.
- Approve the breakpoint change for the month grid (point 1 above).
- Decide on a viewport clamp for the dialogs (point 2 above).
- No page restyle is needed. The 14 rows in sections 2 and 5 are all in shared
  parts or in one dialog each.

## What I did not do

- I changed no app code, no token, no style.
- I did not open the app in a browser, so I make no claim about how a rem value
  looks at a larger text size. The list is a code reading.
- I did not touch `agents/tasks.md`, `agents/status.md`, `DECISIONS.md`,
  `audit/` or `agents/specs/`.
