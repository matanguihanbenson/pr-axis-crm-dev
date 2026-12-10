# UI audit 1, fix round 2

Agent: `ui`. Date: 10 Dec 2026. Standard: `agents/specs/ui-consistency.md` (D-311).
Scope: the login submit check (T-025) and the field height on phones (T-026). No other page,
part or token was touched.

## Job 1, the login submit path

There is no defect. A real mouse click and a real Enter key both sign in and land on
`/dashboard`. The round 1 report said otherwise and that report is now corrected.

How it was checked: a headless Microsoft Edge (158) was started with a DevTools port and driven
by a small Node script that sends real input through the DevTools protocol, `Input.dispatchMouseEvent`
and `Input.dispatchKeyEvent`, against the dev server on `http://localhost:3000` with the accounts
in `.local/dev-accounts.md`.

- Real mouse click on the submit button: the form posts, the session is set, the page lands on
  `/dashboard` in 2.0 to 5.4 seconds across runs.
- Real Enter key in the password field: the same result, 2.1 seconds.
- Event trace on a click: `pointerdown`, `mousedown`, `pointerup`, `mouseup` and `click` all fire
  with `defaultPrevented` false, then `submit` fires on the form and React handles it. That is the
  normal path for a form action.
- Second form: `/settings`, Save settings, real click. A `POST /settings` is sent and the success
  toast "Settings saved" appears. The shared `Button` is the same part on both forms.

Why round 1 was wrong, in three parts:

1. The browser panel was hidden. A hidden page reports `document.visibilityState` `hidden` and
   drops pointer and key input, so every click and key press in that session did nothing. A
   document level click counter stayed at 0.
2. The first click of a session landed before the form hydrated, on a cold dev compile. A form
   action that is not hydrated yet posts natively to the same URL and stays on the page.
3. The Enter test sent `rawKeyDown`, which does not carry the character a browser needs for
   implicit form submission. `keyDown` with `text: "\r"` submits.

No app code changed for Job 1. The shared `Button` already forwards `type` to the native button.

### The test

`tests/form-submit.test.mjs` renders the shared `Button` inside a form and asserts three things:
a `type="submit"` button is produced, a button with no type never submits, and a button with an
`href` renders a link. It fails when the wrapper is made to force `type="button"` (checked by
temporarily adding that line, 1 fail, then reverting to 3 pass).

## Job 2, field height on phones

Below 48rem, `.astryx-text-input` and `.astryx-selector` take `min-height: 2.75rem`, and
`.astryx-checkbox-input` takes the same minimum on its row. The bordered box grows and the
control inside it stays centered, so the border, the text and the corner keep one height. The
checkbox keeps its 24 px square and only its row grows. Above 48rem nothing changes.

Measured at 390 in the same headless Edge:

| Page | Field boxes | Height | Control inside | Spill |
| --- | --- | --- | --- | --- |
| `/contacts` | 3 | 44 | 20, centered | none |
| `/settings` | 9 | 44 | 20, centered | none |
| `/pipeline` | 6 | 44 | 20, centered | none |

- A tap 5 px inside the top edge of the search box, outside the control, focuses the input, so
  the whole 44 px box takes a tap.
- The checkbox row on `/contacts` is 44 px tall and 126 px wide, and its square is still 24 by 24.
- At 1280 the field boxes are still 32 px, so the desktop look is unchanged.

## Screenshots, page and width

All in `agents/reports/ui-audit-1/fix-2/`.

- `login-after-click-1280.png`: `/dashboard` at 1280, after a real mouse click on Sign in.
- `login-after-enter-1280.png`: `/dashboard` at 1280, after a real Enter key in the password field.
- `settings-form-submit-1280.png`: `/settings` at 1280, after a real click on Save settings, with
  the success toast.
- `contacts-390-fields.png`: `/contacts` at 390, 44 px fields, the search box focused by a tap on
  its edge, and the taller checkbox row.
- `settings-390-fields.png`: `/settings` at 390, 44 px fields.

## What could not be checked

- The headless browser is Microsoft Edge, not the packaged Chromium in the Browser panel. The
  panel was hidden for this whole session and drops input, so it could not be used for a real
  click or a real key.
- The contact dialog was not reached: the Add contact control did not open a dialog in the
  headless run, and the reason was not found. The Settings form stands in as the second form.
- Light mode and the other three theme families were not looked at.

## Checks

- `npm run typecheck`: exit 0.
- `npm run build`: exit 0.
- `npm run test:rls`: RESULT PASS.
- `bun test tests/form-submit.test.mjs`: 3 pass, 0 fail.

## Decisions

- D-321, field height on phones, `riv approved, 2026-12-10`, because the owner asked for 44 px
  fields.
- No entry for the submit path, because no shared component changed. The wrong round 1 reading is
  recorded under Corrections in `DECISIONS.md`.
