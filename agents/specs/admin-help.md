# Admin help, what exists and what a task must add

Written 2026-12-13. **Built under T-153** on the same day: the route, the
content file, the panel props, the Help link and the check are in. This spec
still covers the staff screens under `app/(admin)/**`, and it now says what was
built and what waits.

T-153 does not cover **staff accounts and roles**. The admin app has no Users
page and no Roles page today, so no article was written for them. When that
screen lands, it needs its own article and the same check rules.

## The admin routes, as they run today

| Route | Screen | Help today |
| --- | --- | --- |
| `/admin` | Dashboard: Platform, Clients, Open errors | no |
| `/admin/clients` | Clients: the tenant list, search, filters, export | no |
| `/admin/clients/new` | Add client | no |
| `/admin/clients/[tenantId]` | Tenant detail, with eight tabs: `overview`, `onboarding`, `review`, `modules`, `bookings`, `activity`, `actions`, `danger` | no |
| `/admin/clients/[tenantId]/audit-log` | Audit log for one client | no |
| `/admin/clients/[tenantId]/deleted` | Deleted records for one client | no |
| `/admin/clients/[tenantId]/modules/[moduleId]` | One module of one client | no |
| `/admin/notifications` | Notifications inbox | no |
| `/admin/profile` | Profile | no |
| `/admin/account/password` | Change password | no |
| `/admin/account/two-factor` | Two-factor authentication | no |
| `/admin/system` | System: modules, health, provider setup and the other system tabs | no |
| `/admin/system/modules/[moduleId]` | One platform module, its switches and run charts | no |
| `/admin/system/provider-setup` | Provider setup | no |
| `/admin/audit` | Redirects to `/admin/system` | none, it has no screen |
| `/admin/audit-log` | Redirects to `/admin/system` | none, it has no screen |
| `/admin/health` | Redirects to `/admin` | none, it has no screen |
| `/admin/modules` | Redirects to `/admin/system` | none, it has no screen |

Checked in Edge, signed in as `admin.test@pr-axis.dev` on the production build.
The sidebar holds three links only: **Dashboard**, **Clients**, **System**. There
is no **Users** page and no **Roles** page. Staff accounts and roles are not a
screen today; the nearest work happens in a client's `actions` tab and in
`/admin/profile`.

## Is there an admin help route

No. There is no page under `app/(admin)` that serves help, no `help` or `guides`
folder, and the admin shell has no help link. The reason is small and plain:
help was built for the client app only.

## Can the client frame be reused

Mostly, yes.

- `features/help/components/HelpFrame.tsx` takes a `header`, an optional `rail`
  and the article as children. It measures the header itself and sets
  `--help-bar`, so it does not depend on the client layout or on a specific
  header. It can be mounted inside the admin layout without a new layout.
- `HelpPanel` is the part that does not fit. It renders the client search and
  the client tree from `lib/guides-content.ts`, which holds only client topics,
  and it links to `/support/guides/...`.
- `HelpRail`, `HelpText` and `HelpStepPlayer` are content parts and fit both
  areas once the article data is in the tree.

So the frame needs one change: `HelpPanel` takes the tree and the search scope
as props, or gains an admin sibling that renders an admin tree. The frame itself
needs no change.

## What T-153 built

| Step | State |
| --- | --- |
| `/admin/help` and `/admin/help/[...slug]`, which serves `<topic>/<article>` under `app/(admin)` | built, in `HelpFrame`, behind the admin session check |
| `lib/admin-guides-content.ts` | built: four topics, ten articles, its own tree, order, rail list and search index |
| `HelpPanel` takes the tree, the entries, the topics and the hash prefix | built; the client call keeps its defaults |
| `HelpFrame` takes a panel | built; the client frame is otherwise the same |
| One **Help** link in `AdminShell` | built, beside Dashboard, Clients, and System |
| `check-help.ts` reads the admin articles | built: addresses, labels, links, Related, order, rail, panels and shell, with `ADMIN_INTENTIONAL_NOT_BUILT` and its own stale-line guard |

The copy rule holds in every article that touches a tenant's records: an admin
reads one client at a time, never a tenant's private records as that client, and
a data problem is a call to pr-axis support.

## What a task would have had to add (kept for the record)

One task, T-153, for the build. It must do all of this or the help stays missing:

1. A route: `/admin/help` and `/admin/help/[topic]/[article]`, inside
   `app/(admin)`, behind the same admin session check as the other admin pages.
   Do not put admin articles under `/support/guides`, because that route sits in
   the client group and an admin session cannot open it.
2. Content: `lib/admin-guides-content.ts`, in the shape of
   `lib/guides-content.ts` (topics, sections, articles, labels, routes,
   `source`, `related`, optional `shots`), with the articles listed below.
3. The panel: `HelpPanel` takes the tree and the search scope as props, and the
   search reads the articles it is given. One panel, both areas.
4. The shell: one **Help** link in `components/admin/AdminShell.tsx`, pointing at
   `/admin/help`. This is the only line the help agent may change there.
5. The check: `scripts/check-help.ts` reads both content files. The route check
   already reads `app/**`, so `/admin/...` routes pass today. The label corpus
   already reads `app/**`, `components/**` and `lib/**`, so admin labels pass
   too. What is missing is a loop over the admin articles and their own address
   check, plus `INTENTIONAL_NOT_BUILT` for the admin file.

## The articles T-153 wrote, in reading order

Ten articles. Staff accounts and roles are not among them, because the screen does not exist.

Section **Every day**

1. `admin-tenant-list`, The Clients page. What the list is for, the columns, the
   status tabs **Clients** and **Offboarded**, **Search clients**, the six
   filters, **Export**, **Add client**, the empty lines, and the 50 row paging.
2. `admin-tenant-detail`, One client. The eight tabs and what each one answers,
   the **Open the client's app** press, the health card, and the role limits of
   the staff account.
3. `admin-lead-and-deal-review`, The review tab. The lead and deal review a
   staff member does before a client goes live, and what a refusal says.
4. `admin-audit-and-reports`, The audit log and the reports. One client's audit
   log, the platform audit in System, the run charts and their time windows, and
   the export.
5. `admin-system`, The System page. Modules, health, provider setup, the
   platform switches and the refresh line.

Section **Accounts**

6. `admin-your-profile`, Your profile, password and two-factor. The three
   account screens and their failure lines.
7. `admin-notifications`, The admin inbox. The bell, the filters, and what each
   row opens.

Section **Onboarding a client**

8. `admin-add-a-client`, Add client. The form, the checks, and what happens
   after the save.
9. `admin-onboarding-review`, Reviewing onboarding. The onboarding tab, the
    review press and the messages a client sees.
10. `admin-offboard-and-delete`, Remove a client. The danger tab, the deleted
    records tab, what stays and what goes, and the two confirmations.

## Rule that must hold

The same rule as the client help: a change to an admin screen updates its admin
article in the same task, and `check:help` fails when an article names a route
or a label the admin app no longer has. The stale-line guard applies to the
admin file too, with its own `INTENTIONAL_NOT_BUILT`.
