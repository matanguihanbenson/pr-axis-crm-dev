# Phase 7, admin clients, health, modules, audit and system

Phase: 7. Agent: `data`, with `ui` for the screens and `security-fix` for the access defects.
State today: the Clients list and detail are built, the other admin screens are done, and the
provisioning form is built with two manual steps.

## Goal

Close the open items on the admin face, so an admin can provision a client, see its health and
audit trail, and manage modules, with no manual step that the form only reports.

## Steps

1. Fix the Clients list Phone column so it shows `tenants.phone_number` (README blocker 9).
   Riv decided on 10 Dec 2026 to keep a phone column, because the phone matters in a CRM.
   Below the `md` breakpoint the phone becomes a small line under the client name, and the
   column header is not drawn. The shared `DataTable` stacked layout already carries a label
   per cell, so the phone needs one cell that renders the number under the name.
2. Remove "Open tenant account" (D-312, README blocker 10, task T-018). No read-only tenant
   view, no admin sign-in as a client, and no admin read of client content. The admin face
   keeps the tenant name, plan, status, usage counts, errors and health only.
3. Provision the per-client n8n parent workflows, or keep them a named manual step with the
   reason. The workflow templates are not in this repo.
4. Check one audit row per admin action on a dev tenant, and one audit failure surfaces its
   code.
5. Walk the admin pages in the `ui` agent's page list and fix only the inconsistencies the UI
   standard names.

## Files it touches

`app/(admin)/admin/clients/`, `app/(admin)/admin/system/`, `app/(admin)/admin/health/`,
`components/admin/`, `lib/db/audit.ts`, `scripts/`.

## Checks

- `npm run typecheck`
- `npm run build`
- A dev provisioning run to the end, with each step's result.
- One audit row per admin action, and one forced audit failure.

## Out of scope

- A new admin screen or a new route.
- The tenant's own client screens.
- A change to the health chart or its bucket maths.

## Resolved by the owner on 10 Dec 2026

- Phone column: kept, with the number under the name below `md`. D-312 and README blocker 9
  carry the wording.
- "Open tenant account": removed. D-312 records the decision and why. Removal is task T-018.

## Open question, pending riv

Nothing in this phase is open. The n8n parent workflow templates are still not in this repo,
so step 3 stays a named manual step until they arrive.
