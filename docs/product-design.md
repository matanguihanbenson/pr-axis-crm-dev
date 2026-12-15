# pr-axis CRM product design guide

Updated December 15, 2026 · T-169 · Design guidance for the next implementation

Use this alongside `AGENTS.md`, `rules.md`, the platform spec, the task brief and the relevant decision entries. The spec and confirmed product decisions govern behavior, access and copy. This guide describes the layout work and the reasoning behind it. Treat its recommendations as pending product review. Read the current code before extending a pattern.

## What users should be able to do

A new owner should understand what is set up, which step is possible today, and who can help with the rest. A returning team member should see work that needs them, identify the right person, and act from the list or record. A system administrator needs to spot an unhealthy business and inspect its operational details without reading its customer data.

For every page, answer four questions before adding controls.

1. **Where am I?** Name the current record, view or time period. Keep the active location, parent link and scope visible.
2. **What needs my attention?** Put a next action, due date, exception or result in the first useful block. Distinguish empty, zero, loading, disabled and failed.
3. **What can I do here?** Place the common create action in the page bar. Put edit, complete, reply, restore or remove beside the affected record, where the product already supports it.
4. **Where can I check the detail?** Give each row a real destination. Keep history and configuration available without making people read them before acting.

A useful test is to hide the sidebar after reaching the page. A person should still be able to identify the current scope, act on a visible record, recover from an error and get back to their previous context.

## Audit and layout decisions

| Area | Friction observed | Design to carry forward |
| --- | --- | --- |
| Sign-in, signup, verification | Different frames and widely spaced actions made a single process feel discontinuous | One compact `AuthShell`, a clear heading, related controls, a primary submission and a separate recovery path |
| Onboarding | Progress was hard to read and a failed action could be retried as a different action | Named steps with a current marker, grouped fields, visible help, predictable keyboard focus and a summary before submitting |
| Dashboard | Blocks competed for attention. Setup was coupled to counts and a long queue buried the chart | Immediate work first, incomplete setup, comparable counts, then follow-ups alongside source and attention information |
| Reports | Six equally weighted prose cards repeated information. The separate services table overflowed narrow screens | One time scope, paired money figures, two labelled visual comparisons and a responsive service breakdown |
| Lists | Search and scope looked detached from results. Individual rows competed like separate panels | One visual boundary around controls and results. Group by a meaningful dimension and separate neighbors with hairlines |
| Records | Long single-column stacks hid the next step and related records | Start with identity and status, prioritize active work, pair related sections at wide widths, leave history reachable |
| Settings | Management pages appeared after long forms | Permission-aware destinations first, URL-backed tabs, one save path per existing form |
| Admin | Static platform checks displaced client health, with little path from indicator to investigation | Client health first, direct business links, a jump to open errors and separate configuration presence |

### Keep the visual language

- Keep the sidebar, Help navigation, existing themes, sticky utilities and compact controls. Use the density of a Help topic list as the reference for scanning. Give related items a shared edge.
- Use the theme's background for the work area, surface for a panel, raised for a selected control or group heading, and hairline for boundaries. Keep accent for actions, focus and data marks. A status needs text as well as color. Avoid extra palette values, decorative borders, gradients and shadows.
- The page heading is the only visible h1. A section gets an h2, and a group inside it an h3. The standard hierarchy is page title at the base step, section titles and row identities at the small step, supporting facts at the extra-small step. Standalone account steps may use the larger heading. Use tabular figures for currency, dates and comparisons.
- Use the existing spacing scale. The normal workspace gap is 4. A compact section uses horizontal padding 4 and vertical padding 3. Rows use a smaller vertical step. Keep associated labels close to values and leave more space between sections. Use shared defaults before adding per-screen spacing.
- A Lucide icon can identify a section or action. Place it to the left of the label, align it to the first line, and hide decorative marks from assistive technology. Keep text for unfamiliar actions. Name icon-only controls and expose their meaning to keyboard and touch users.
- Give one concept one home. A section heading, explanatory sentence and empty state that say the same thing need editing. Prefer a single helpful explanation at the point of use.

## Page patterns

### Entry and setup

Use `components/auth/AuthShell.tsx` and `AuthHeading` for account screens. Keep the account identifier visible throughout verification when it is safe to do so. Show a delivery failure instead of saying a code arrived. A resend and a verify submission are separate actions. A recovery action stays accessible when the original submission fails.

In `OnboardingStepper`, keep the order and saved draft controlled by the existing step logic. Use the visible step heading for focus after navigation. Keep related fields in named groups. A phone input owns enough width for both the country and number. Pair opening and closing times under their day. Keep Back, Skip where allowed, Save for later and the forward action distinguishable. Review saved facts before final submission. Retry the same operation that failed. Never infer successful delivery or saved state from a click.

Dashboard setup is a separate checklist. Read `lib/db/setup.ts` for the source of each step. A check means the corresponding event is saved. Show the first incomplete step as current, keep the rest discoverable with native disclosures, and hide the checklist only on actual completion. Count all prescribed steps. If a step needs staff, give the user a route to ask for help. Opening a ticket does not itself complete the step. The current new-lead automation is pending its recipe store, and the settings form has no country/time-zone editor. When those capabilities ship, replace their support destinations with the real authorized controls and verify saved progress.

### Dashboard and reports

- `NeedsNowCard` distinguishes today’s bookings, replies, new leads and quiet deals. Each visible heading links to the relevant workspace. The number is the server count, while the preview has at most three rows. Never use the preview length as a total. Keep route-feature checks around destinations.
- Put the existing Add lead dialog in reach of people allowed to create leads. Use exactly the same source options, duplicate check, validation, toast and server action as Leads. Preserve unsaved input when the action fails.
- Present the dashboard summary as one aligned group using `Stat`. Keep each reporting period in its label. Never draw a graph comparing unrelated numbers just because they fit the same row.
- Follow-ups keep their date order and 50-row paging. Open the exact deal at `/pipeline/[id]`. The current contact screen does not mount the old follow-up anchor. In the deal's Next action section, reuse `FollowUpEditor` with the assignees already read by `getDealPage`. Keep the version check, role check, feature gate and server feedback. A missing date and a missing action need different cues. Render calendar dates as dates without shifting the day across time zones. On wide screens the queue has three of five tracks. The other two carry source comparisons and contact attention. When a panel is unavailable, return its space to the others.
- Share one instant and time zone between dashboard readers. Use `dashboardWindow` for midnight, the next midnight and the start of the seven-day window. Use an inclusive start and exclusive end. A local day can last 23 or 25 hours. Exclude deleted, test and canceled bookings from both today's preview and total. The waiting queue includes older unanswered conversations while the reply count covers the last seven days.
- The Reports range is a `ViewSwitcher` with real URLs. Always show the date interval. Money won comes from won archive rows in the period. Show a previous comparison only where the reader has previous wins. Open money is a current snapshot. Keep the business currency and the existing money formatter.
- New contacts by source counts arrivals. The best source for people served uses completed visits. A promotion can generate many arrivals without leading the second measure. Keep the measures separately named.
- Appointment creation uses the creation date. Appointment status uses the scheduled start. The current reader combines confirmed and completed. Label that grouping explicitly. Never divide the latter by the former or claim a conversion rate. Services use meeting types ordered by bookings and the existing attribution for won money. The reader attributes each served person's win to the latest completed meeting type in the period.
- `ComparisonBars` is a server-rendered comparison for nonnegative counts sharing one unit. Pass stable keys, human labels and counts. Each chart scales to its own maximum with a floor of one. Read the numbers across charts, never compare the pixel lengths of separate charts. The semantic label and exact value remain in the document when the graphic is hidden. Show a useful zero state for an empty dataset. Preserve the shared time-series chart for real time buckets. Require actual ordered dates before drawing trends.
- Use the existing reader for each surface. The dashboard’s weekly source list is a fixed subset of contact sources and its dates follow its existing reader. Reports groups sources differently. Do not describe the dashboard chart as a complete channel mix or promise reconciliation across different periods. Check T-059 before changing those definitions.

### Collections and actions

A collection normally reads in this order.

1. A compact page bar names the collection and offers its most common action.
2. Just above the results, group the search field, scope or tabs, filters and clear action. Give every field a visible label. Preserve active search and sort when paging and reset the page when changing scope. A clear action must restore a real unfiltered view.
3. Use `DataTable` when comparing columns. Use an ordered or unordered list when the row tells a short story. Use a board for stage movement and a calendar for time. Avoid turning every record into a separate card. Use the table's embedded mode when an enclosing panel already provides the edge. Use numeric columns for comparable amounts and align header and values.
4. Start a row with the person, company, ticket subject or thing. Keep urgency, time, value and status scannable. Secondary context can occupy a second line. Keep the next action close. A link and an independent action must be siblings. Avoid nesting a button inside a link.
5. Preserve the selected record, filters and pagination across detail navigation where supported. Put destructive actions in a deliberate secondary position and use the existing confirmation and recovery rules. Never introduce a Delete action for a record whose business rules prohibit it.

Every `DataTable` has a rightmost Actions column. Keep up to three frequent actions visible as icon-only Astryx buttons with the shared hairline border and control radius. Put the remaining actions under one ellipsis menu. Give each icon an accessible name and tooltip. Use links for navigation and the shared confirmation dialog for actions that change status or remove access. Copy actions show a check and copied label in place without a success toast. An action column must not turn the whole row into a link with nested controls.

| Workspace | Prioritize | Retain |
| --- | --- | --- |
| Leads | Weekly context, source groups, who is waiting, Mark contacted | Existing tabs, duplicate handling and revisit rules |
| Contacts and companies | Identity, useful associations and contact methods | Show deleted, restore path, sort, filters and pagination |
| Pipeline | Stage, next step, due date, value and record actions | Current board, alternate views, searchable create workflow and source/phone icons |
| Tasks | Due group, task, completion control and date | Assigned person and links, including undated work |
| Bookings and calendar | Appointment time, customer and meeting method | Visible list filters, details link, existing calendar views and separate settings modal |
| Quotes and services | Work, price, quantities, status, availability | Existing draft, send and catalog permissions and state transitions |
| Reviews and support | Request or subject, state, age and response | Distinct received reviews, follow-up actions, ticket detail and Help access |
| Messages | Person, unread state, last useful line, reply | Existing channel switcher and conversation context |

### Customer directories and the contact record

Lead with identity. In Companies put the name and website together, then show the number of linked people and the available ways to reach the company. In Contacts pair the name and source. Keep Company, Last activity and Contact since separate so a new relationship can be distinguished from a recent conversation. Use `ContactMethods` for phone and email links. A click on a method must never activate the surrounding record link. On phones the label stays next to its own value. Test with one short record as well as with a long address. An intrinsic-width table body can leave half the panel empty even when no overflow test fails.

Open a person with one identity strip and the existing actions. On Overview, surface the earliest dated action on an open opportunity and the next eligible booking. Show an explicit empty line when a connected capability has no work. The action opens its own opportunity. Tasks opens the person's queue and carries the person into Add task. Keep status and linked company close to the deals, followed by notes, custom fields, recent messages and a five-event preview. Activity opens the shared cursor timeline, 50 events at a time. The overview can also include deal and review summaries. Keep the timeline reader's event types distinct. Offer Visits only with the calendar feature. Load only the selected view.

In Leads, show a seven-day source comparison with both bars and counts. Next to it show who still needs a first reply, including the oldest wait. The age of this queue can exceed seven days. A source heading groups the current page of people. The tabs and bars use database totals across pages. Keep the most useful action, Mark contacted, beside the waiting person. A lead can lack an activity date and still belong in All.

### Tasks and history

Open is a due-date queue. Hide empty groups. Preserve the task title, the linked record, the owner and a readable due date. Use a date-only formatter for the due day. Overdue work needs a text cue as well as a color. Keep creation in the header and the fields in the shared modal, with no second form above the queue.

Completed is a separate list of done tasks, sorted by completion instant with a deterministic ID tie-breaker. Use the business time zone for that instant. Reopening restores the original due date and clears the completion timestamp, but it does not erase activity history. Activity is a permanent, newest-first event log for creation, assignment, edits, completion and reopening. Each event names its actor and time. Page the log by 50 rows with a stable timestamp and id order. The migration backfill uses only the created and completed dates that were actually stored and labels their actor as unknown. Keep task notes out of history payloads. Keep a selected person when switching views; Show all tasks clears that filter. Completion and reopening need confirmation, optimistic updates, rollback, Retry and server-confirmed feedback.

### Services and quotes

Keep the service name and duration together. Align prices numerically and show whether the business still offers each service. A row opens `/services?service=<id>`. Preserve the list page on the return path. Put Edit in the shared header for an authorized user. Give the service one heading, a short facts section, the full description and record dates. In businesses using bookings, pair the status breakdown with up to five recently added visits for the current business year. Only offer a booking link if the user can open the list.

Label the estimate **Value at current price**. It multiplies this year's linked bookings by the current service price, including cancellations. Exclude test and deleted appointments. It cannot establish payments or historic revenue. Show the chart's numbers beside the bars and explain the estimate in the info popover. With bookings off, reclaim the extra column and skip appointment reads.

In Quotes, scan the number and title together. Leave the customer, status, expiration date and total as distinct fields. Filters reset the page. The business date determines expiry of an unanswered quote. Sent and draft views exclude expired quotes. Accepted and declined quotes keep the customer's answer. Preserve the existing price calculation from the lines.

### Scheduling

Use a seven-date selector, one selected agenda and links to other booked days. The date number and visit count need different visual weights. Indicate the selected date with the active surface, underline and accessible date state. Keep today identifiable even when another day is selected. Give both arrows names and preserve the range in the URL. Today restores the current business date. Derive the query bounds from local midnights, including across daylight-saving changes. A date with no hours configured needs different wording from an explicitly closed day.

On Booking and Appointments, keep the search and filters in the list header. Put the date in a consistent first column. Group the name with the time range, pair the meeting method with its icon and keep the status readable on narrow screens. Pass the filter state to booking details. Keep the configuration tabs in Booking settings.

### Messages and reviews

A new inbox can still be used for internal work. Explain who can read the team thread. Give people with send access a composer and a direct path to start the conversation. Keep the channel and unread or reply indicators in the list. Explain planned connections in Add platform. An empty search and a cleared unread list need different recovery actions from a first visit. The connection shortcut must never start third-party authorization on its own.

Use Received for submitted feedback, Requests for delivery history and Ask for reviews for eligible people. The summary stays at the top, but only the active list is loaded. Give stars a spoken rating. Use native disclosure for long feedback and keep stars-only ratings visible. Order unanswered requests by longest wait and let users page within a filter. Ask all uses only the current page's eligible addresses and confirms the count before sending. Keep Google feedback separate from ratings submitted here.

### Records, settings and admin

Keep one identity block. When a breadcrumb bar stands alone, put the record heading immediately below it. Booking details use this pattern with the time and status together. Keep Appointment and Customer icons on the left. Contact Overview leads with the next follow-up and booking, followed by status and commercial context. Keep Visits and Activity reachable when provided. Company details pair business and people, then deals and bookings. Lead and opportunity details prioritize next work. Preserve the link back to the person.

Use `FactList` for label/value pairs. In narrow containers let the label sit above its value. In a wider panel align labels and values in columns. Keep long emails and custom fields readable. Never truncate the only copy of an important number or name. A value may contain a control. For example, the Account panel keeps the A2P badge and its help button together in one value. At a viewport width of 1024 the account column had only 194 CSS pixels for its content. Check the actual panel width before deciding a row can sit side by side.

In Settings, preserve the authorization checks for Users, Your fields and test messages. Group the page into URL-backed tabs (`?tab=business`, `?tab=team`, `?tab=money`, `?tab=email`, `?tab=bookings`, `?tab=connections`) above the content, keep one page heading, and keep the panels mounted so a partly edited form is not lost when someone checks another tab. Warn in one plain line when someone leaves a tab with unsaved changes. Keep one save action for the single business form. Keep separate review settings and connection actions independent. Provider sign-in starts only when someone presses Connect. A native form keeps Next from prefetching the authorization endpoint just because the action is visible. Where an external action needs confirmation, keep it pending until the server returns.

In Admin, start with operational health and link from the business name to its admin record. Keep health history in the existing chart, errors near their remedies and missing setup items near progress. The admin surface is for operational metadata. Never fetch client conversations to decorate it. Show presence of a credential only. A limited event list cannot supply a platform-wide count.

## Implementation and review checklist

- Re-read repository decisions and task ownership. Check which route actually renders the page. For example, admin health redirects to the admin dashboard. Inventory existing components and run Astryx guidance before building.
- Reuse `PageHeader`, `CardHeader` with optional icon, info and action slots, `CardBody`, `Stat`, `DataTable`, `ViewSwitcher`, `FactList`, `EmptyState`, `InfoPopover`, `Modal` and shared field wrappers. Keep theme changes in the design system. Introduce a shared utility only when the responsibility is new.
- Put authentication, feature and role decisions on the server. Preserve tenant filters and RLS. Changing what a person can see does not authorize a new action. Keep business logic out of the presentation layer.
- Test first use, normal activity, a long name and email, no matching results, a disabled feature, a read-only role, a failed save, and a partial read failure. A hidden feature should leave no empty column or broken shortcut. Verify one failure cannot turn another panel into a false zero.
- Check 320, 360, 390, 414, 768, 1024, 1280, 1440, 1920 and 2560 CSS pixels. At the smallest sizes stack fields and keep target areas usable. Let tables collapse into labeled rows. At larger sizes constrain prose and keep the shell’s centered maximum measure. Check the same views at 200% zoom, with a keyboard, in both theme modes and with reduced motion.
- Inspect screenshots, then exercise the controls. Test actual destinations, including a list → record → back trip, editing without losing in-progress work, a range switch after refresh and keyboard dismissal of a dialog. Verify the saved result on a dev tenant before claiming a mutation works. Never send real customer messages as part of presentation QA.
- Record the actual checks, route gaps, current dependencies and open product questions. Update this guide if a shared pattern changes. Follow the repository decision, task and scoped-commit process. Leave deployment to the owner.
