# pr-axis CRM Toast notification spec (coding-agent build spec)

DRAFT for riv's approval, NOT sent anywhere.

Repo: the pr-axis CRM platform repo (the same repo as the platform spec). This spec is a NEW shared system, built once in the platform repo and used by the admin app and the client app. The onboarding subdomain has its own copy, in its own repo (pr-axis-crm-onboarding), defined by this same spec, kept in sync by the spec, not by a shared package. There is no shared folder, no shared package, and no import from one repo to the other.

This spec covers ONLY the toast notification system. It does not change any existing page, any existing action, or any existing data. It adds feedback to actions that already exist.

Stack: same as the platform spec §3.6 (Next.js 16.4.5, React 19.3.1, TypeScript, Tailwind CSS 4.3.5, Supabase, Vercel). Node.js 24.22.3 or 26.13.1, the newest patched LTS Vercel supports at build time, never Node 20 or 25.

Companion specs: the platform spec (pr-axis-crm-platform-spec.md, the full build spec, §7 has the client app screens, §8 has the admin app, §11 has the error taxonomy), the Clients page spec (pr-axis-crm-clients-page-spec.md), the Clients, Add Client, and Onboarding admin spec (pr-axis-crm-clients-onboarding-spec.md), the onboarding subdomain spec (pr-axis-crm-onboarding-subdomain-spec.md), the admin sidebar refactor spec (pr-axis-crm-admin-sidebar-refactor-spec.md), the theme spec (pr-axis-crm-theme-spec.md), rules.md (the full rule set), AGENTS.md (the short version, repo root). Read all of them before writing code. This spec is the authority for the toast notification system. If it disagrees with the platform spec on toasts, this spec wins and the platform spec must be corrected to match.

## 0. How to read this spec (rules for the coding agent, read first)

This spec is the authority for the toast notification system. If it disagrees with AGENTS.md or rules.md, this spec wins and those files must be corrected to match.

Read AGENTS.md and rules.md in full before writing code in every build phase (§10). They contain the rules that apply to every file in this repo: version pinning, DRY, comments, security, structure, copy.

Do not invent a table, field, component, route, or endpoint that is not in this spec or the platform spec. If one is missing, flag it, do not create it.

No em-dashes in any user-facing copy. Use commas or periods. American English throughout.

Never invent copy. Every label, heading, and message comes from this spec, the platform spec, or a source riv approved. If copy is missing, flag it, do not write your own.

Every feature covers the full lifecycle and has loading, empty, and error states where it applies.

Use Astryx components for all standard UI. Inventory them via the CLI first and use only confirmed components and props. Pin the version. Record it in the README.

DRY (rules.md §3): before writing a new function, component, or route, search the codebase for one that already does it. If it exists, reuse it. If two methods do the same thing, delete one and update all callers. When you fix a bug, search for the same logic elsewhere and eliminate the duplicate first, then fix it once. There is ONE toast system in this repo, not one per page. No page builds its own toast, its own stack, or its own timer.

Comments (rules.md §1 and §2): a comment explains WHY, not WHAT. Never restate the code. No file-header summaries, no commented-out code, no TODO without an owner and a condition. A comment must be updated or deleted in the same change as the code it describes. Find the root cause first. A timing workaround (setTimeout(..., 0), a forced re-render, an artificial delay) is allowed only when the cause is in a third-party library or a browser quirk, and its comment must state the root cause, why this workaround was chosen, what the proper fix would be, and when to revisit it. Never copy a workaround to another component.

Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand. Do not touch the private app repo, the company site repo, DNS, Cloudflare, Name.com, or any Vercel setting outside this platform's own project. Do not touch the onboarding repo. The onboarding copy of this system is built separately, in its own repo, from this same spec.

Update the standing rules from this spec. After building the toast system, update AGENTS.md and rules.md at the repo root from this spec: add the toast rules to both files, and change nothing else in them. The toast rules in rules.md are §13. The toast rules in AGENTS.md are the "Toasts" section. If the spec and the rules files disagree after the update, the spec wins and the rules files must be corrected to match.

Report progress at the end of each build phase (§10): what was built, what was tested, what failed. Report QA as pass/fail per gate (§11). If any gate fails, say which one and why, and do not claim the work is done.

## 1. What this is

A system-wide toast notification system for the CRM platform. Whenever the user (admin or client) does something that changes state, turning a module on or off, changing a theme, updating info, creating, deleting, sending, approving, exporting, a toast appears at the bottom right to confirm it. When something fails, a toast appears to say what went wrong. The toast is feedback, never a blocker. It never stops the user, never asks for a decision, and never covers the page.

The toast system is one shared system, built once, used everywhere. It is NOT one toast per page. Every page, every action, every mutation in the admin app and the client app uses the same provider, the same hook, and the same stack. The onboarding subdomain has its own copy of the same system, built from this same spec in its own repo.

The toast is built on the Astryx Toast component (@astryxdesign/core/Toast, with the useToast() hook and ToastViewport). The agent inventories Astryx via the CLI first, uses only confirmed components and props, and pins the version. The toast element itself (the card, the icon, the title, the message, the close button) comes from Astryx. The stacked-cards viewport, the deck behaviour, the hover expand, the max 5, and the timers are custom, built on top of Astryx, in a ToastStack component. The agent does NOT use Astryx's default vertical stacking. The default Astryx stacking shows toasts rising in a vertical list. This spec replaces that with the stacked deck in §4.

## 2. Decisions locked (riv, 28 Nov 2026)

Every mutation shows a toast. Every create, update, delete, toggle, send, approve, export, and settings save in the admin app and the client app shows a success toast when it works and an error toast when it fails. No mutation is silent. The toast copy for each action is in §6. If an action is not in §6, the rule is: title is what happened ("Client updated"), message is the detail, type is success on success and error on failure.

The toast appears at the bottom right, fixed. On desktop, 16px from the right edge and 16px from the bottom edge. On mobile (below 768px), full width with 16px padding on the left and right, still at the bottom.

The toasts stack like a deck of cards, not a rising vertical list. The most recent toast is on top, fully visible. Older toasts peek out behind it. Hovering (or tapping, on touch) expands the stack into a vertical list so every toast can be read. The stack holds at most 5 recent toasts. See §4 for the exact behaviour.

Each toast has an icon that is relevant to it. The icon comes from the toast type by default (success, error, warning, info), and §6 lists a specific icon for an action where one is more relevant (for example, a Power icon for a module toggle, a Palette icon for a theme change). The icon is a Lucide icon, 16px, in currentColor, inside a coloured circle. No emoji as icons, ever.

The toast system is built on Astryx Toast (@astryxdesign/core/Toast, useToast(), ToastViewport). The toast element comes from Astryx. The stacked-cards viewport is custom, built on top of Astryx, because Astryx's default stacking is a vertical list and riv wants a deck. The agent verifies Astryx Toast exists via the CLI inventory before building. If Astryx Toast is not available, the agent flags it and does not build a custom toast from scratch without riv's approval.

Auto-dismiss: success and info toasts dismiss after 5 seconds, warning toasts after 8 seconds, error toasts stay until the user dismisses them. A toast with an action button lasts 8 seconds (so the user has time to click it), except an error toast with an action button, which stays until dismissed. The timer pauses while the stack is hovered (or expanded on touch) and resumes when the mouse leaves (or the stack collapses).

Action buttons, resolved by riv, 28 Nov 2026. A toast can have an action button. Delete toasts get an "Undo" button that restores what was deleted. Created toasts get a "View" button that opens what was created. The action button is a text button on the toast, next to the close button, in the accent colour. Clicking it runs the action and dismisses the toast. Only the toasts listed in §6 have an action button. No other toast gets one. See §6 for the exact list, and §4 for the duration rule.

The toast system never breaks an action. If the toast fails to show, the action still completes, and the failure is logged to the console. A toast is feedback, never a dependency.

The toast copy is in §6. The agent never invents toast copy. If an action's copy is missing from §6, the agent flags it, uses the general rule in §2 (title is what happened, message is the detail), and lists the missing copy in the build report for riv to approve.

## 3. The toast system (provider, hook, stack, data model)

One provider, one hook, one stack, in the platform repo. The onboarding repo has its own copy of the same three pieces, from this same spec.

ToastProvider. A React context provider, mounted once at the app root, in app/layout.tsx (admin app and client app share the root layout, so one provider covers both). It holds the toast list in state (an array, at most 5, most recent first). It renders the ToastStack. It exposes the toast functions through context. Every page in the app is inside the provider, so any component can show a toast.

useToast(). The hook any component calls to show a toast. It returns toast, success, error, warning, info, and dismiss. Usage: toast.success({ title: "Module turned on", message: "Missed-call text-back is now on for Smith Plumbing." }), or the shorthand success("Module turned on", "Missed-call text-back is now on for Smith Plumbing."). The hook is the ONLY way to show a toast. No component renders a toast directly, no component builds its own toast state, no component uses Astryx's Toast element directly. Everything goes through useToast().

ToastStack. The component that renders the toasts, fixed at the bottom right. It reads the toast list from the provider and renders each toast as an Astryx Toast element, with the custom deck layout in §4. It handles the hover expand, the collapse, the timers, and the dismiss animations. One ToastStack per app, rendered by the provider. No page renders its own stack.

Toast data. Each toast is an object: id (a uuid, generated when the toast is created), type (one of success, error, warning, info), title (string, required, the headline), message (string, optional, the detail), icon (a Lucide icon name, optional, defaults to the type icon in §5), duration (milliseconds, optional, defaults to the type duration in §4), action (optional, a label and a callback, see §6 for which toasts have one), createdAt (a timestamp, set when the toast is created). The toast list is ordered most recent first. The list never holds more than 5. When a 6th toast is added, the oldest is removed.

Files. components/shared/ToastProvider.tsx (the provider and the context), components/shared/ToastStack.tsx (the stack, the deck, the animations, the timers), components/shared/useToast.ts (the hook), lib/toast.ts (the toast type, the type icons, the type durations, and the copy table from §6, if the agent puts the copy in code rather than inline). The agent states the files in the build report. One implementation per behaviour (rules.md §3). No toast logic in a page, no toast state in a page, no second provider.

## 4. The stacked cards behaviour (the deck)

This is the core of the spec. The default Astryx stacking shows toasts rising in a vertical list, one after another. This spec replaces that with a deck of stacked cards.

Collapsed (the default state). The toasts stack like a deck of cards, overlapping. The most recent toast is on top, fully visible, at full size and full opacity. Each older toast peeks out from behind the one in front of it, offset down by 10px and scaled to 96%, with decreasing opacity: the 2nd toast at 85% opacity, the 3rd at 70%, the 4th at 55%, the 5th at 40%. Only the top edge of each older toast is visible, just enough to show there is a stack. The stack shows a count badge on the top toast when there is more than 1 toast, a small circle with the number (for example, "3"), in the top right corner of the top toast, next to the close button.

Hover to expand (desktop). When the mouse enters the stack, the stack expands smoothly into a vertical list, so every toast can be read. Each toast animates to its full position, full size, full opacity, with an 8px gap between toasts, most recent on top. The animation is 250ms, ease-out. The count badge hides while expanded, because every toast is visible.

Mouse leave to collapse. When the mouse leaves the stack, the stack collapses back to the deck, with the same 250ms ease-out animation. The count badge reappears if there is more than 1 toast.

Tap to expand (touch, mobile). On a touch device, there is no hover. Tapping the collapsed stack expands it into the vertical list. Tapping the stack again, or tapping outside the stack, collapses it back to the deck.

New toast while collapsed. The new toast slides in on top, from the right, 250ms ease-out. The previous top toast shifts down into the deck, becoming the 2nd toast. The oldest toast, if the stack already holds 5, fades out and is removed.

New toast while expanded. The new toast appears at the top of the vertical list, sliding in from the right, 250ms ease-out. The other toasts shift down by one position. If the list already holds 5, the oldest fades out and is removed.

Dismiss (the close button). Each toast has a close button (an X, 16px, in the top right corner). Clicking it removes that toast with a 200ms fade and slide to the right. The remaining toasts shift to fill the gap, with the same 200ms animation. Dismissing the top toast reveals the next toast underneath it.

Action button. A toast listed in §6 with an action has a text button on the toast, next to the close button, in the accent colour, with the label from §6 ("Undo" or "View"). Clicking it runs the action and dismisses the toast with the same 200ms fade and slide. "Undo" restores what was deleted: the component that deleted the record keeps the deleted record's data, passes it to the Undo callback, and Undo re-creates the record with the same data. The delete itself happens immediately, the row is deleted, and Undo re-inserts it. "View" navigates to what was created: the client details page for a created client, the contact for a created contact, the calendar for a booked appointment. The action is only available while the toast is visible. A toast with an action button lasts 8 seconds (instead of 5 for a success or info toast), so the user has time to click it. An error toast with an action button stays until dismissed, the same as any error toast.

Auto-dismiss and the timer. Success and info toasts dismiss after 5 seconds, warning toasts after 8 seconds, error toasts do not auto-dismiss, they stay until the user closes them. A toast with an action button lasts 8 seconds, except an error toast with an action button, which stays until dismissed. The timer for a toast pauses while the stack is hovered or expanded, and resumes when the mouse leaves or the stack collapses. A toast that is individually hovered (in the expanded list) also pauses its timer. When a toast's timer finishes, it dismisses with the same 200ms fade and slide as a manual dismiss.

Max 5. The stack never holds more than 5 toasts. When a 6th toast is added, the oldest is removed immediately, with a fade out. The user never sees more than 5. There is no scroll, no "show more", no toast history page in v1.

Order. Most recent on top, oldest at the bottom, in both the collapsed deck and the expanded list.

Position. The stack is fixed at the bottom right, 16px from the right edge and 16px from the bottom edge, on desktop. On mobile (below 768px), the stack is full width with 16px padding on the left and right, still at the bottom. The stack never covers the sidebar, never covers the top of the page, and never blocks a button the user needs. If the page has a bottom bar or a floating action button, the stack sits above it.

## 5. Toast types and icons

Four types. Each type has a default icon, a colour, and a default duration. The icon is a Lucide icon, 16px, in currentColor, inside a coloured circle on the left of the toast. The colour comes from the theme variables, never a hardcoded hex, except the type colours below, which are the standard semantic colours and are the same in every theme.

Success. Icon: CheckCircle2. Colour: green (#22c55e on dark, #16a34a on light, or the theme's success colour if one exists). Duration: 5 seconds. Used when an action worked.

Error. Icon: XCircle. Colour: red, the error colour (#ef4444 on dark, #dc2626 on light, or the theme's error colour if one exists). Duration: stays until dismissed. Used when an action failed. The message is the detailed error, with the error code where one exists.

Warning. Icon: AlertTriangle. Colour: amber (#f59e0b on dark, #d97706 on light, or the theme's warning colour if one exists). Duration: 8 seconds. Used when something needs attention but did not fail (for example, a module was turned off, a code is about to expire).

Info. Icon: Info. Colour: trust blue (#60a5fa on dark, #2563EB on light). Duration: 5 seconds. Used for plain information (for example, a code was copied, a link was copied).

A toast can pass a custom icon, a Lucide icon name, which replaces the type icon but keeps the type colour. §6 lists the custom icon for an action where one is more relevant. If §6 lists no custom icon, the type icon is used. The custom icon is always a Lucide icon, 16px, in currentColor, never an emoji.

## 6. Toast copy (the exact words for each action)

Every toast has a title (required) and a message (optional). The title is what happened, short, in plain language. The message is the detail, one sentence. The copy below is approved by riv. The agent uses these exact words. If an action is not in this table, the rule is: title is what happened, message is the detail, type is success on success and error on failure, icon is the type icon. The agent flags the missing copy in the build report for riv to approve, and uses the general rule in the meantime.

### Admin app

| Action | Type | Title | Message | Icon | Action button |
|---|---|---|---|---|---|
| Module turned on | success | Module turned on | [Module name] is now on for [Business name]. | Power | (none) |
| Module turned off | success | Module turned off | [Module name] is now off for [Business name]. | Power | (none) |
| Theme changed | success | Theme changed | Theme set to [Theme] [Mode]. | Palette | (none) |
| Mode changed | success | Mode changed | Mode set to [Light/Dark]. | Sun, Moon | (none) |
| Client created | success | Client created | [Business name] is now in Onboarding. Send them the onboarding link. | UserPlus | View (opens the client details page) |
| Client updated | success | Client updated | [Business name] was updated. | Check | (none) |
| Client paused | success | Client paused | [Business name] is paused. Their app and workflows are off. | Pause | (none) |
| Client resumed | success | Client resumed | [Business name] is active again. | Play | (none) |
| Client offboarded | success | Client offboarded | [Business name] is offboarded. Their data is kept. | Archive | (none) |
| Client restored | success | Client restored | [Business name] is back. | Undo2 | (none) |
| Onboarding link sent | success | Onboarding link sent | Sent to [contact] by [Email/SMS/WhatsApp]. | Send | (none) |
| Code regenerated | success | New code generated | The old code no longer works. The new code is on the details page. | RefreshCw | (none) |
| Client approved | success | Client approved | [Business name] is now Active. Their login invite was sent. | Check | (none) |
| Changes requested | success | Changes requested | Your note was sent to [Business name]. Their status is back to Onboarding. | Send | (none) |
| Note added | success | Note added | (no message) | StickyNote | (none) |
| Note deleted | success | Note deleted | (no message) | Trash2 | Undo (restores the note with the same data) |
| Credential added | success | Credential added | [Label] was added. | KeyRound | (none) |
| Error marked resolved | success | Error resolved | Marked as resolved. | Check | (none) |
| Workflow retried | success | Workflow retried | A new run was started. Watch it in Recent runs. | RotateCw | (none) |
| Report exported | success | Report exported | [filename] downloaded. | Download | (none) |
| Clients exported | success | Clients exported | [filename] downloaded. | Download | (none) |
| Preferences saved | success | Preferences saved | Your notification preferences were saved. | Check | (none) |
| Password changed | success | Password changed | (no message) | KeyRound | (none) |
| Two-factor authentication on | success | Two-factor authentication on | (no message) | ShieldCheck | (none) |
| Two-factor authentication off | success | Two-factor authentication off | (no message) | ShieldOff | (none) |
| Any action failed | error | Could not [action] | [detailed error message, with the error code where one exists] | XCircle | (none) |

### Client app

The client app screens are in the platform spec §7 (Dashboard, Contacts, Pipeline, Messages, Calendar, Reviews, Settings). The same rule applies: every mutation shows a toast. The copy follows the same pattern (title is what happened, message is the detail). The main client actions are:

| Action | Type | Title | Message | Icon | Action button |
|---|---|---|---|---|---|
| Contact created | success | Contact created | [Contact name] was added. | UserPlus | View (opens the contact) |
| Contact updated | success | Contact updated | [Contact name] was updated. | Check | (none) |
| Contact deleted | success | Contact deleted | [Contact name] was deleted. | Trash2 | Undo (restores the contact with the same data) |
| Settings saved | success | Settings saved | Your settings were saved. | Check | (none) |
| Business added | success | Business added | [Business name] is ready. Finish its setup to start sending. | Building2 | View (opens the new business) |
| Business renamed | success | Name saved | (no message) | Check | (none) |
| Slot added | success | Slot added | You can add one more business now. | CreditCard | (none) |
| Business removed | success | Business removed | [Business name] is kept for 30 days. You can restore it free until then. | Archive | Undo (restores the business at no charge) |
| Business restored | success | Business restored | [Business name] is back with its data. | Undo2 | (none) |
| Theme changed | success | Theme changed | Theme set to [Theme] [Mode]. | Palette | (none) |
| Message sent | success | Message sent | Sent to [Contact name]. | Send | (none) |
| Appointment booked | success | Appointment booked | [Contact name] on [date] at [time]. | CalendarCheck | View (opens the appointment in the calendar) |
| Appointment cancelled | success | Appointment cancelled | [Contact name] on [date] at [time]. | CalendarX | (none) |
| Lead won, with a company | success | Won | [Name] is now a contact, and [Company] is in Companies. | UserCheck | (none) |
| Lead won, no company | success | Won | [Name] is now a contact. | UserCheck | (none) |
| Leads won | success | Leads won | [Count] leads are now contacts. | UserCheck | (none) |
| Lead marked lost | success | Lead marked lost | The reason is on their record. | XCircle | (none) |
| Leads marked lost | success | Leads marked lost | [Count] leads now show the same reason. | XCircle | (none) |
| Set for later | success | Set for later | You will see this lead again on [date]. | CalendarCheck | (none) |
| Leads set for later | success | Leads set for later | [Count] leads come back on [date]. | CalendarCheck | (none) |
| Lead saved | success | Lead saved | [Name] was updated. | Check | (none) |
| Lead reopened | success | Lead reopened | The lead is back on the Open tab. | RotateCcw | (none) |
| Leads reopened | success | Leads reopened | [Count] leads are back on the Open tab. | RotateCcw | (none) |
| Any action failed | error | Could not [action] | [detailed error message, with the error code where one exists] | XCircle | (none) |

The message inside the Add a business dialog is not a toast. It is inline copy, and it is written in
`agents/specs/businesses.md` section 6 with the numbers it shows read from settings.

### Onboarding subdomain

The onboarding subdomain shows toasts only for step saves. The submit shows a full page message ("Thanks, your onboarding is in. We'll review it and get you live shortly."), not a toast. The code entry errors are inline, not toasts.

| Action | Type | Title | Message | Icon | Action button |
|---|---|---|---|---|---|
| Step saved | success | Progress saved | (no message) | Check | (none) |
| Step save failed | error | Could not save this step | [detailed error message] | XCircle | (none) |

## 7. Where toasts are triggered (the action to toast mapping)

The rule is: every mutation shows a toast. The toast is shown by the component that performs the action, immediately after the server function returns, on success and on failure. The toast call is the last step of the action handler, after the data is saved and the UI is updated. The toast never blocks the action, never waits for the user, and never replaces the page's own success or error display. If a page already shows an inline success or error (for example, the Add Client confirmation screen, the onboarding Done step), the toast is still shown, because the toast is the system-wide feedback and the page is the local feedback.

Admin app. Every action in §6's admin table shows its toast. The module toggles (tenant detail Modules card, System Modules tab) show a toast on toggle. The theme and mode changes (tenant detail Edit form, admin Profile, sidebar footer switcher) show a toast on change. The Add Client submit shows a toast on success ("Client created") and on failure (error toast). The Overview Edit form save shows a toast. The Pause, Resume, Offboard, Restore, Approve, Request changes, Send onboarding link, Regenerate code, Add note, Delete note, Add credential, Mark resolved, Retry workflow run, Export CSV (clients and reports), Save preferences, Change password, and 2FA actions all show their toast.

Client app. Every mutation on the client screens in the platform spec §7 shows a toast, per §6's client table and the general rule.

Onboarding subdomain. Only the step save shows a toast (success on save, error on failure). The code entry, the form steps, and the submit do not show toasts, because they have their own inline feedback and full page messages.

No toast for navigation, for opening a page, for opening a dialog, or for hovering. A toast is only for a state change, a mutation, a send, an export, or a failure. Reading data never shows a toast.

No duplicate toasts. If the same action is triggered twice in a row (for example, the user double-clicks a toggle), the second toast replaces the first, it does not add a second identical toast. The toast list is deduplicated by title and message: if a toast with the same title and message already exists in the stack, the existing one is refreshed (its timer restarts) instead of adding a duplicate.

## 8. Design

Astryx Toast (@astryxdesign/core/Toast, useToast(), ToastViewport) for the toast element. Inventory via the CLI first, use only confirmed components and props. Pin the version. Record it in the README. The toast element (the card, the icon, the title, the message, the close button) comes from Astryx. The ToastStack (the deck, the hover expand, the timers) is custom, built on top of Astryx, because Astryx's default stacking is a vertical list and this spec replaces it with the deck in §4.

Palette (platform spec §9, and the theme spec §4): the toast uses the theme variables (--bg, --surface, --raised, --hairline, --text, --muted, --accent), never a hardcoded color, except the type colours in §5, which are the standard semantic colours and are the same in every theme. The toast background is --raised, the border is --hairline, the title is --text, the message is --muted.

Type: Inter (self-hosted). The title is 14px, semibold. The message is 13px, regular. The toast width is 360px on desktop, full width with 16px padding on mobile.

Spacing and radius: 8px spacing scale. The toast has 12px radius. The icon circle is 32px, with a 16px icon inside. The close button is 16px, in the top right corner.

Icons: Lucide, in currentColor, 16px. No emoji as icons, ever.

No AI-slop markers: no gradients, no glow, no stock photos, no fake stats, no lorem ipsum, no placeholder text that ships, no "AI-powered" copy.

Responsive: desktop-first, but it must not break at 768px or at 390px. On mobile, the stack is full width with 16px padding, still at the bottom, and the deck behaviour still works, with tap to expand instead of hover.

Reduced motion: respect prefers-reduced-motion. When reduced motion is on, the expand, collapse, slide-in, and dismiss animations are instant (no transition), and the toast still appears and disappears.

The toast never covers a button the user needs. If the page has a bottom bar, a floating action button, or a chat input, the stack sits above it.

## 9. Errors (the toast system must never break an action)

Per platform spec §11. A vague error is a bug. Every error has a code, a cause, and a fix. The string "Something went wrong" never appears anywhere, including in a toast.

If the toast system fails (the provider is not mounted, the hook is called outside the provider, a toast fails to render), the action still completes, and the failure is logged to the console (with the error and the toast that failed). The user sees no error about the toast. A toast failure is never shown as a toast.

If useToast() is called outside the ToastProvider, it throws a clear error in development ("useToast must be used inside ToastProvider"), and in production it logs the error and does nothing, so the action still completes.

If a toast's icon name is not a valid Lucide icon, the type icon is used instead, and the invalid name is logged to the console. The toast still shows.

If a toast's title is missing or empty, the toast is not shown, and the missing title is logged to the console. A toast without a title is a bug, not a silent failure.

## 10. Build order, step by step for the coding agent

Build in this order. Do not skip a phase. Report progress at the end of each phase (what was built, what was tested, what failed). Read AGENTS.md and rules.md in full before starting each phase.

Phase 0, The system. Build the ToastProvider, the useToast() hook, the ToastStack (the deck, the hover expand, the tap expand, the timers, the dismiss, the max 5), and the toast types and icons (§3, §4, §5). Wire the provider into the app root (app/layout.tsx). Done when: a test page can call useToast() and show a toast at the bottom right, with the correct icon and colour, and the deck behaviour works (multiple toasts stack as cards, hover expands them into a list, max 5 holds).

Phase 1, Admin app actions. Wire the toast calls into every admin action in §6's admin table and §7 (module toggles, theme and mode changes, Add Client, Overview Edit, Pause, Resume, Offboard, Restore, Approve, Request changes, Send onboarding link, Regenerate code, Add note, Delete note, Add credential, Mark resolved, Retry workflow run, Export CSV, Save preferences, Change password, 2FA). Done when: each action shows its toast with the exact copy in §6, on success and on failure, and no action is silent.

Phase 2, Client app actions. Wire the toast calls into the client app actions in §6's client table and §7 (contact create, update, delete, settings save, theme change, message send, appointment book and cancel). Done when: each action shows its toast with the exact copy in §6, on success and on failure.

Phase 3, Onboarding subdomain. Build the onboarding copy of the system in the pr-axis-crm-onboarding repo, from this same spec (provider, hook, stack, deck, timers). Wire only the step save toast (success on save, error on failure). Done when: saving a step shows "Progress saved", a failed save shows the error toast, and the submit still shows its full page message, not a toast.

Phase 4, Rules update. Update AGENTS.md and rules.md at the repo root from this spec, per §0 rule 11. Add the toast rules to both files, and change nothing else in them. Done when: rules.md has the new §13 (Toasts) and AGENTS.md has the new "Toasts" section, both matching this spec, and every other section in both files is unchanged.

Phase 5, QA. Run all QA gates (§11) in dev and report pass/fail per gate. Fix what fails. Do not report done until every gate passes.

## 11. QA gates (all must pass in dev before the agent reports done)

All gates run in the dev environment, on test tenants, never on prod. Prod is never used for testing.

1. The ToastProvider is mounted at the app root. A test page can call useToast() and show a toast at the bottom right, with the correct type icon and colour.
2. The stacked deck: with 3 toasts in the stack, only the most recent is fully visible on top, the 2nd peeks out behind it offset down by 10px and scaled to 96% at 85% opacity, the 3rd peeks out behind the 2nd at 70% opacity. The count badge shows "3" on the top toast.
3. Hover expands the stack: hovering the stack expands it into a vertical list, 8px gap, every toast fully visible and readable, most recent on top, with a smooth 250ms ease-out animation. The count badge hides while expanded.
4. Mouse leave collapses the stack back to the deck, with the same 250ms ease-out animation, and the count badge reappears if there is more than 1 toast.
5. Max 5: adding a 6th toast removes the oldest, with a fade out. The stack never holds more than 5.
6. Dismiss: clicking a toast's close button removes that toast with a 200ms fade and slide to the right, and the remaining toasts shift to fill the gap.
7. Auto-dismiss: a success toast dismisses after 5 seconds, a warning toast after 8 seconds, an error toast stays until dismissed. The timer pauses while the stack is hovered and resumes on mouse leave.
8. Every admin action in §6 shows its toast with the exact title, message, type, and icon, on success. Every failed admin action shows an error toast with the title "Could not [action]" and the detailed error message.
9. Every client action in §6 shows its toast with the exact title, message, type, and icon, on success and on failure.
10. The onboarding step save shows "Progress saved" on success and the error toast on failure. The submit shows its full page message, not a toast.
11. The toast system never breaks an action: disabling the provider (in a test) still lets the action complete, and the failure is logged to the console. A toast with a missing title is not shown, and the missing title is logged.
12. No duplicate toasts: triggering the same action twice in a row refreshes the existing toast (its timer restarts) instead of adding a duplicate.
13. Mobile 768px and 390px: the stack is full width with 16px padding, still at the bottom, the deck behaviour works, tapping the stack expands it into a list, tapping again or tapping outside collapses it. Console clean.
14. DRY and structure: there is ONE toast system in the repo (one provider, one hook, one stack). No page has its own toast, its own stack, or its own timer. AGENTS.md and rules.md were read before each phase (the build report states this).
15. The rules update: rules.md has the new §13 (Toasts) and AGENTS.md has the new "Toasts" section, both matching this spec, and every other section in both files is unchanged (verified by diff).
16. No regressions to the rest of the admin or the client app (the toast system adds feedback, it does not change any page, any action, or any data). Report the QA results as a list with pass/fail per gate. If any gate fails, say which one and why, and do not claim the work is done.

## 12. What NOT to do, and what to do instead

Do not build a toast per page. Do NOT add toast state, a toast stack, or a toast timer to a page. Do this instead: use the shared useToast() hook, which is the only way to show a toast.

Do not use Astryx's default vertical stacking. Do NOT let toasts rise in a vertical list, one after another. Do this instead: use the custom ToastStack deck in §4, collapsed cards that expand on hover.

Do not show more than 5 toasts. Do NOT let the stack grow, scroll, or add a "show more" link. Do this instead: when a 6th toast arrives, remove the oldest, so the stack never holds more than 5.

Do not invent toast copy. Do NOT write your own title or message for an action. Do this instead: use the exact copy in §6. If an action's copy is missing, use the general rule (title is what happened, message is the detail), flag the missing copy in the build report, and do not ship invented copy.

Do not let a toast block the user. Do NOT make a toast modal, do NOT make it ask for a decision, do NOT make it cover a button. Do this instead: the toast is feedback only, at the bottom right, dismissible, and it never stops the user.

Do not let a toast failure break an action. Do NOT throw if the toast fails, do NOT roll back the action because the toast did not show. Do this instead: log the toast failure to the console and let the action complete.

Do not use an emoji as a toast icon. Do NOT put an emoji in a toast. Do this instead: use a Lucide icon, 16px, in currentColor, from §5 or §6.

Do not hardcode a colour in a toast. Do NOT put a hex colour in the toast component. Do this instead: use the theme variables, except the type colours in §5, which are the standard semantic colours.

Do not write a vague error toast. Do NOT show "Something went wrong" in a toast, or any equivalent. Do this instead: show the detailed error message, with the error code where one exists.

Do not build the onboarding copy of this system in the platform repo. Do NOT add an onboarding toast to the admin app or the client app. Do this instead: build the onboarding copy separately, in the pr-axis-crm-onboarding repo, from this same spec.

Do not add an action button to a toast that §6 does not list one for. Do NOT put an "Undo" or "View" button on every toast, and do NOT invent an action for a toast. Do this instead: only the toasts in §6 with an Action button column entry get one, and the action does exactly what §6 says it does.

Do not change anything else in AGENTS.md or rules.md when updating them from this spec. Do NOT rewrite the rules files, do NOT renumber their sections, do NOT change their other sections. Do this instead: add the toast rules (§13 in rules.md, the "Toasts" section in AGENTS.md) and change nothing else.

Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand.

## 13. Open decisions for riv (not the agent's)

No open decisions remain. The action buttons decision was resolved by riv on 28 Nov 2026: yes, add them. Delete toasts get an "Undo" button that restores what was deleted, created toasts get a "View" button that opens what was created, per §6. A toast with an action button lasts 8 seconds, so the user has time to click it.
