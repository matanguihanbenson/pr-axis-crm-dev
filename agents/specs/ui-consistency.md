# UI consistency, spec

Standard: the way every page of pr-axis CRM looks and behaves. The `ui` agent works from this
file. It does not override `rules.md`, `AGENTS.md` or the platform spec. Where this file and the
platform spec disagree, the platform spec wins and this file is corrected.

Decision: D-311.

## 1. Goal

The product must feel like one product. A person who moves from `/contacts` to `/admin/health`
must not notice a different button, a different input height, a different corner, a different
gap, or a different hover. Consistency here means the same feel and the same styling of every
part. It does NOT mean the same layout. A page may keep its own layout where the content needs
it.

The standard is written down because a rule that lives only in someone's taste cannot be
checked. The `ui` agent judges a page against this file and against the repo's own decisions.
It does not restyle a page because it prefers another look.

## 2. The source of truth

Read these before any judgement. They win over taste.

- `lib/themes.ts` is the only file that defines a colour. It holds the four families
  (`charcoal`, `midnight`, `sand`, `forest`), light and dark, the seven palette variables
  (`--bg`, `--surface`, `--raised`, `--hairline`, `--text`, `--muted`, `--accent`), the status
  tones (`--status-ok`, `--status-warn`, `--status-danger`), the Tailwind aliases
  (`--color-bg`, `--color-surface`, `--color-raised`, `--color-hairline`, `--color-ink`,
  `--color-muted`, `--color-accent`), the Astryx aliases, and `themeVariables()` and
  `applyTheme()`.
- `app/globals.css` maps those variables to Tailwind utilities, sets `--radius-card` and
  `--radius-control` to the Astryx `sm` step (`--radius-inner`), collapses
  `--radius-element`, `--radius-container` and `--radius-page` onto the same step, sets
  `--font-sans` to self-hosted SF, and sets the body size to `0.875rem` with `line-height: 1.5`.
  It also holds the shared focus ring, the badge and toast surface overrides, the side nav row
  styles, and the reduced motion block.
- `components/ui/` holds the primitives: `Button.tsx` (variants `primary`, `secondary`,
  `ghost`, `danger`; sizes `sm`, `md`, `lg`; `iconOnly`; `isLoading`), `Card.tsx`
  (`Card`, `CardHeader`, `CardBody`), `Badge.tsx` (tones `neutral`, `ok`, `warn`, `danger`),
  `Input.tsx` (`Input`, `PasswordInput`, `Textarea`, `Checkbox`, `Select`, `fieldStatus`).
- `components/shared/` holds the single implementations: `Modal`, `ConfirmDialog`, `EmptyState`,
  `ErrorBox`, `InfoPopover`, `Popover`, `DataTable`, `DataTableSelection`, `SearchField`,
  `LiveSearchField`, `PageHeader`, `HeaderUtilities`, `Breadcrumbs`, `BackBreadcrumbs`,
  `DetailTabs`, `Pagination`, `FactList`, `TagList`, `CountBadge`, `StatusDot`, `CopyButton`,
  `OptimisticSwitch`, `useOptimisticMutation`, `ToastProvider`, `ToastStack`, `useToast`,
  `RunLineChart`, `WorkspaceShell`, `ThemeModeSwitcher`, `FileField`, `GuideMarkdown`.
- `DECISIONS.md` holds the reasons behind them. Search it for `Theme`, `radius`, `spacing`,
  `Appearance`, `focus` before calling something wrong.

A page that builds its own button, card, table, dialog, empty state, search field, toast or
focus ring is a defect. The shared part comes first.

## 3. The standard

### 3.1 Colour

- A colour comes from a token in `lib/themes.ts` or from the status tones. No raw hex, no
  `bg-[#fff]`, no `text-[#111]`, no Tailwind palette class such as `bg-gray-100`.
- The family accent is the only accent. It paints text, icon, focus ring, selected state and
  the primary control fill, and `--color-on-accent` is the text that clears it.
- Status meaning uses `--color-ok`, `--color-warn`, `--color-danger` and the `Badge` tones.
  Status colour never decorates a screen.
- No gradient, no glow, no glassmorphism. This is a rule, not a preference.
- A change to one colour is a change in `lib/themes.ts` or in a shared component. A one-page
  colour override is a defect.

### 3.2 Type

- One family: `--font-sans`, self-hosted SF, with its system fallback.
- Sizes come from the token scale already in use: body `0.875rem` with `1.5` line height, the
  small step (`--font-size-sm`, `text-xs`), the base step for card titles (`text-base`
  semibold), and the page title (`text-base` semibold). No page invents a size, a weight or a
  line height.
- Body text and helper text sit at the muted token, never a hardcoded gray.
- Readable line length: body copy stays inside about 60 to 80 characters. `PageHeader` already
  caps its description at `max-w-3xl`. A new block of prose needs its own cap or a narrower
  column.
- No em-dashes in user-facing copy. American English. No emoji as an icon.

### 3.3 Spacing, radii and depth

- Spacing uses the shared steps: `gap-2`, `gap-3`, `gap-4` between related controls, `p-5`
  for card body and header padding, `px-5 py-4` for the card header, modal header and modal
  footer. A page does not invent `p-[13px]` or `gap-[7px]`.
- One corner: the four px step behind `--radius-card` and `--radius-control`. Every surface and
  control uses it. No page carries a larger radius.
- Depth: the repo uses hairlines, not shadows. A new shadow needs a `DECISIONS.md` entry and
  riv's approval.
- Elevation reads as `--bg`, then `--surface`, then `--raised`. A card sits on `surface`, a
  popover or modal on `raised`.

### 3.4 Units

- Use `rem` for size, spacing, type, radii and breakpoints. `0.125rem` for the focus ring,
  `0.25rem` for the corner, `40rem` for a breakpoint.
- Use `px` only where a physical pixel is meant: a true 1 px hairline border, a 0.5 px line, or
  an SVG viewBox. A new `px` value is named in the `ui` agent's report with its reason.
- `rem` in a media query is required, so a larger browser text size still changes the layout.
- Existing `px` values are cleaned by T-002 and later by the phase that fixes them. This spec
  does not run that sweep.

### 3.5 Every component, every state

Each part below must have all eight states, and the states must look and behave the same on
every page. A missing state is a finding.

1. Default.
2. Hover. The same fill or text shift as its shared part. No page adds its own hover colour.
3. Focus. Keyboard focus shows the shared ring: `0.125rem` solid accent with a `0.125rem`
   offset from `app/globals.css`, or the neutral field ring on an Astryx field. A click does not
   draw the field ring (the `data-focus-modality` rule). Focus is never removed without a
   replacement.
4. Active and pressed. Uses the pressed overlay token, not a new colour.
5. Disabled. Uses `--color-text-disabled` and the muted border. A disabled control stays
   readable and never hides its label.
6. Loading. `Button` shows its spinner through `isLoading` and blocks the action. A skeleton
   matches the real shape. A toggle keeps its own pending state (`OptimisticSwitch`), so one
   toggle cannot put another into loading.
7. Empty. `EmptyState` with a Lucide icon, a title, a message and an optional action, centered.
   The `icon` prop is required. An empty list is never a blank area.
8. Error. `ErrorBox` with a code, a cause and a fix for the admin, plain language for the
   client. "Something went wrong" never appears. A form field error is announced and names the
   field.

Part by part:

- Button: four variants, three sizes, icon only with `aria-label`, loading, disabled.
- Input, Textarea, Select, Checkbox: label, hint, error, disabled, and `PasswordInput` for every
  password field.
- Card: header with title, optional description, optional action, optional info button, body,
  and the flush body for a table or list.
- Table: `DataTable` only. Header sort with `ChevronUp`, `ChevronDown` and `ChevronsUpDown`,
  row hover, selected row, the stacked layout below `md`, and pagination at 50 rows.
- Tabs: `DetailTabs`. The hover is the label colour change, not a filled chip.
- Modal: `Modal` only, centered, shared frame. No page imports `Dialog` directly.
- Toast: shown only through `useToast()`. Never a page-level toast.
- Info button: `InfoPopover` only.
- Search: `SearchField` or `LiveSearchField` only.

### 3.6 Responsiveness, 320 px to 2560 px

Named widths the `ui` agent must look at: 320, 360, 390, 414, 768, 1024, 1280, 1440, 1920,
2560.

- 320 to 390: one column, no horizontal scroll, no clipped table, touch targets at least 44 by
  44 CSS px, the sidebar is a drawer, and a modal fits the viewport.
- 768 to 1024: two columns where the content allows. Tables stay on the stacked layout the
  shared `DataTable` carries.
- 1280 to 1440: the reference layout.
- 1920: content keeps a readable measure. A paragraph does not run the full screen width. A
  table grows to the width it needs and then stops. A card does not become a wide empty band.
- 2560 and above: a max-width container holds the content, or a second column carries more
  data. State the choice per page. A page that leaves the content pinned to the left edge with
  the rest empty is a finding. A page that stretches a table to 2500 px with no readable line
  length is a finding.
- The primary action stays reachable at every width, and the page header content does not
  collapse into one crowded line at 320 px.

### 3.7 Accessibility

- Keyboard: every interactive part is reachable with `Tab`, in a sensible order, with no trap.
  The skip path, the drawer and the modal close all work from the keyboard.
- Focus: always visible, using the shared ring named in 3.5.
- Labels: every field has a visible label or an accessible name. A placeholder is not a label.
  Icon-only controls carry `aria-label`.
- Contrast: body text and muted text clear 4.5:1. Large text and UI borders clear 3:1. Measure
  the pairs in light and dark, in at least two families, and name them in the report.
- Heading order: one `h1` per page, from `PageHeader`. No skipped level. A card title is an
  `h2`, an empty state or a nested section title is an `h3`.
- Landmarks: one `header`, one `nav`, one `main`. The sidebar and the page body are landmarks.
- Form errors: announced with `role="alert"` or the field's own error slot, and the message
  names the field and the fix.
- Touch targets: at least 44 by 44 CSS px on touch widths.
- Zoom to 200%: the page stays usable, with no clipped text and no horizontal scroll.
- Reduced motion: `prefers-reduced-motion` turns off every animation, including the toast deck
  expansion and any view transition. This is already in `app/globals.css` and must not be
  bypassed.
- Native first: use the platform element before writing JavaScript for it, per `rules.md` §12.
  No ARIA that the guidance did not ask for.

### 3.8 Saving actions

- A save that can be reversed shows its change at once and rolls back if the server refuses. Success waits for the server. Never show a success toast before the server confirms.
- Every such save uses the shared save helper beside `useOptimisticMutation`. If the save is still running after about 0.5 seconds, show a loading toast with an animated spinner and a short label that names the job, such as "Saving the booking…". Never use a fixed "Loading…" label.
- When the save finishes, dismiss the loading toast and show the existing success, error or warning toast. Keep those toast words exactly as they are.
- Money, a booking's final state, invoice sending and actions that cannot be undone wait for the server, then confirm. The booking status badge is the exception because flipping it back is harmless.

## 4. Phases

Each phase is one task in `agents/tasks.md`. One phase at a time, one agent. A phase reports
before the next one starts.

- Phase A, inventory and findings. Walk every page, list the shared part each control uses, and
  list every page that builds its own part. No code change except the shared part a defect
  needs.
- Phase B, tokens and units. Fix the findings that a token or a unit fixes, in
  `lib/themes.ts`, `app/globals.css` or the shared component. Uses the T-002 list. No one-page
  override.
- Phase C, component states. Bring every shared part to the eight states in 3.5, and point
  every page at it.
- Phase D, responsiveness. Fix the widths in 3.6, including the max-width containers for 1920
  and 2560.
- Phase E, accessibility. Fix the items in 3.7.
- Phase F, proof. The final walk, with the pages and widths in section 5, before the work is
  reported done.

## 5. How the `ui` agent proves its work

- `npm run typecheck` passes.
- `npm run build` passes.
- `npx astryx doctor --built .next` reports no failure when an Astryx part changed.
- Start the dev server on `127.0.0.1` and look at the real app. Reading the code is not proof.
- Pages to look at: `/login`, `/signup`, `/onboarding`, `/dashboard`, `/contacts`,
  `/contacts/[id]`, `/pipeline`, `/calendar`, `/messages`, `/reviews`, `/booking`, `/settings`,
  `/support`, and on the admin face `/admin/clients`, `/admin/clients/[tenantId]`,
  `/admin/clients/new`, `/admin/modules`, `/admin/system/modules/[moduleId]`, `/admin/health`,
  `/admin/audit-log`, plus the public `/booking/[slug]` and `/preview/[slug]`.
- Widths to look at: the ten widths in 3.6, on each page it touched.
- Theme check: change the family and the light or dark mode in Settings, Appearance, and look
  again. A token that fails in one family is a finding.
- Report: the pages and widths looked at, the theme families looked at, every defect found,
  every shared part created or changed, every new `px` value and why, and the checks with their
  results.
- Say plainly what could not be seen. If a page needs a signed-in dev tenant and no credentials
  are in `.env.local`, say so and report the pages that open plus the code for the rest. A page
  the agent did not look at is unverified, and the report says so. Never write that a screen
  looks right when it was not seen.

## 6. Out of scope

- App logic, data access and access decisions.
- A new layout for a page that already works. Consistency is styling, not layout.
- A repo-wide `px` sweep. That is T-002 and the phase that applies its list.
- A new theme family, a new component, or a new route.
- Any gradient, glow, shadow or decorative effect.
- Restyling a page because the agent prefers another look.

## 7. Decisions and open questions

- D-311 records this standard, approved by riv on 10 Dec 2026.
- D-008 sets the default theme and excludes gradients.
- D-042 sets the appearance provider key per business.
- Open, pending riv: whether any page may keep a shadow. The repo has none today, so this spec
  says no until riv approves one.
