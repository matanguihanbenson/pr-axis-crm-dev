# Audit enforcement: SQL and RLS test matrix

This is the evidence set for the audit enforcement plan in D-069 and D-073: one service-role-only writer for app audit rows, with direct table inserts removed once every path is verified. Each case names the phase it applies to.

## 1. Phases

| Phase | State | What is true |
|---|---|---|
| **P1** | Current dev state | `public.audit_log_insert` returns the inserted row and is executable by `service_role` only. `lib/db/audit.ts` writes through it with the service-role client. `audit_log` keeps its insert grants and its admin-only insert policy. |
| **P2** | After the revocation migration | Direct `audit_log` writes are revoked from `authenticated`, `anon`, `public` and `service_role`; the insert policy is dropped. The RPC and the security-definer SQL functions remain the only writers. |
| **BOTH** | Must hold in P1 and P2, and again after any change to `audit_log`, `audit_log_insert`, `recordAudit`, or `logHealthEvent` | |

Out of scope: business rollback beyond the audit row, provider credential paths, and the n8n write-back endpoint.

## 2. Verified baseline (dev, 29 Nov 2026)

| Fact | Live value |
|---|---|
| `audit_log` RLS | enabled, not forced |
| `audit_log` policies | `audit_log_admin_select` (SELECT, `is_praxis_admin()`), `audit_log_admin_insert` (INSERT, `with check is_praxis_admin()`) |
| `authenticated` grants on `audit_log` | INSERT, SELECT, REFERENCES, TRIGGER, TRUNCATE. No UPDATE, no DELETE |
| `service_role` grants on `audit_log` | INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER; `bypassrls = true` |
| `anon` grants on `audit_log` | none |
| `audit_log_insert` | security definer, owner `postgres`, returns `public.audit_log`, `authenticated` execute false, `service_role` execute true, raises `CRM_AUDIT_WRITE_FAILED` with `SQLERRM` in `detail` |
| App writer | `lib/db/audit.ts` `recordAudit` calls the RPC with `getAdminSupabase()`; no TypeScript path inserts into the table |
| SQL writers | `set_tenant_theme`, `set_tenant_contact_deleted`, `restore_tenant_record` call the helper as definer |
| `health_events` policies | `health_events_admin_select`, `health_events_admin_update`, both `is_praxis_admin()` |

Three facts make part of this matrix a failing P1 baseline and a required P2 change:

1. `authenticated` holds `TRUNCATE` on `audit_log` (also REFERENCES and TRIGGER). Verified live: a client session can truncate the table. The audit log is therefore not append-only for a signed-in client.
2. `service_role` holds UPDATE, DELETE and TRUNCATE, so the app's own server key can rewrite or erase the trail.
3. `authenticated` holds INSERT, and the only insert policy is admin-only, so a `praxis_admin` session can still insert any tenant or actor directly. P2 closes that by revoking the grant.

## 3. Invariants under test

- **I1** A client session never writes an `audit_log` row directly, by SQL, PostgREST, or RPC.
- **I2** `actor_id`, `actor_role` and `tenant_id` come from the server session or the definer function, never from request input.
- **I3** An action that reports success has its audit row. A missing row fails the action.
- **I4** A failed audit write rolls back the business write it accompanied, and writes exactly one tenant-scoped `health_events` row.
- **I5** The audit trail is append-only: no API role can insert, update, delete or truncate it outside the approved writers.

## 4. Fixtures

Create through the Auth Admin API (auth users need the auth schema), then the rows through the service role. Delete everything at the end.

| Fixture | Value |
|---|---|
| Tenant A | slug `matrix-a`, timezone `UTC` |
| Tenant B | slug `matrix-b`, timezone `UTC` |
| Client owner | `matrix-client@example.com`, member of A as `client_admin`, active A |
| Second client | `matrix-other@example.com`, member of B only, active B |
| Platform admin | `matrix-admin@example.com`, profile role `praxis_admin`, no tenant |
| Contact | one row in A (`Matrix Contact`) |

```sql
-- Run as the service role after the auth users exist and their ids are known.
insert into public.tenants (slug, business_name, timezone)
values ('matrix-a', 'Matrix A', 'UTC'), ('matrix-b', 'Matrix B', 'UTC');

insert into public.tenant_members (user_id, tenant_id, role) values
  ('<client-id>', '<tenant-a>', 'client_admin'),
  ('<other-id>',  '<tenant-b>', 'client_admin');

update public.profiles
   set tenant_id = '<tenant-a>', active_tenant_id = '<tenant-a>'
 where id = '<client-id>';

update public.profiles
   set tenant_id = '<tenant-b>', active_tenant_id = '<tenant-b>'
 where id = '<other-id>';

update public.profiles set role = 'praxis_admin' where id = '<admin-id>';

insert into public.contacts (tenant_id, name, phone, source, stage)
values ('<tenant-a>', 'Matrix Contact', '+15550009999', 'manual', 'New');
```

The placeholders (`<client-id>`, `<tenant-a>`, and so on) are substituted by the runner. The psql harness in section 5 shows the concrete form.

## 5. Harness

Two harnesses are used, and each case names the one it needs.

**A. psql role simulation** for denial, grant and policy cases. Verified on dev, 29 Nov 2026.

```sql
begin;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '<client-id>', 'role', 'authenticated')::text,
  true
);
set local role authenticated;
-- case statements here
rollback;
```

- `set local role authenticated` needs the connecting role to be a member of `authenticated` or a superuser. Use a direct database connection, never the service API.
- `auth.uid()` reads `request.jwt.claims ->> 'sub'`, so the same policies run as for a real session.
- A failed statement aborts the transaction. Run each denial in its own `begin` and `rollback`, or inside a `do` block with an `insufficient_privilege` handler.
- The truncate cases run inside a transaction and always roll back.

**B. Real server action** for the support, admin and health-event cases. A throwaway login signs in with the anon key, the action runs through the app's server Supabase client, and the service role reads `audit_log` and `health_events` back. This is the only harness that proves the actor and tenant come from the session.

Verified harness behaviour in P1: client direct insert `42501` RLS, client RPC `42501 permission denied for function audit_log_insert`, client `select` on `audit_log` returns 0 rows, client `truncate public.audit_log` was allowed (gap, D5), `service_role` RPC returned a row, `service_role` direct insert was allowed.

## 6. Matrix

| ID | Phase | Proves | Action | Expected result |
|---|---|---|---|---|
| S1 | P1 | Client support write | `createTicketAction` with a valid form | No error; one `ticket.created` row with tenant, actor = signed-in user, role `client_admin`, target = ticket id; no `CRM_AUDIT_WRITE_FAILED` health row |
| S2 | P1 | Client support reply and status | `replyAction`, `setTicketStatusAction` | One row each: `ticket.client_replied`, `ticket.client_status_changed` |
| S3 | P1 | Definer writers still work | Client `set_tenant_theme`, `set_tenant_contact_deleted` | One `tenant.theme_updated` / `contact.deleted` row; both roll back on a forced failure (H2) |
| F1 | BOTH | Direct insert, own tenant and actor | Client session `insert` into `audit_log` | `42501 new row violates row-level security policy for table "audit_log"` |
| F2 | BOTH | Direct insert, other tenant | Same, with tenant B | `42501`, same message |
| F3 | BOTH | Forged actor or role | Insert with `actor_id` = admin id, `actor_role` = `praxis_admin` | `42501`; the insert policy has no client branch |
| F4 | BOTH | Client calls the writer | `rpc('audit_log_insert', ...)` as the client | `42501 permission denied for function audit_log_insert` |
| F5 | BOTH | Forged actor through input | Action given another user's id in `FormData` | Row actor is the session user; the posted id never appears in `actor_id` |
| F6 | P2 | Admin cannot write directly either | `praxis_admin` session `insert` | P2: permission denied for table `audit_log` (grant revoked). P1: allowed by the admin policy, which is the forgery surface P2 closes |
| A1 | P1 | Admin tenant write | Tenant status change action | Row with tenant, actor = admin, role `praxis_admin` |
| A2 | P1 | Platform write | System settings save | Row with `tenant_id = null` |
| A3 | P1 | Service-role path | `createTenantWithOnboarding` | `tenant.created` row with the acting admin |
| A4 | BOTH | Writer contract | `service_role` calls `audit_log_insert` | Returns the inserted row: id, tenant, actor, role, action, detail |
| D1 | BOTH | Client insert | `insert` as `authenticated` | P1: `42501` from the policy. P2: permission denied for table |
| D2 | BOTH | Anonymous insert | `insert` as `anon` | Permission denied for table `audit_log` |
| D3 | P1, then P2 | Server-key insert | `insert` as `service_role` | P1: allowed (grant plus `bypassrls`). P2: permission denied for table |
| D4 | BOTH | Client update and delete | `update`, `delete` as `authenticated` | Permission denied for table (no grant) |
| D5 | P2 | Client truncate | `truncate public.audit_log` as `authenticated` | Permission denied. P1 fails today: allowed |
| D6 | P2 | Server-key rewrite | `update`, `delete`, `truncate` as `service_role` | Permission denied. P1 fails today: allowed |
| D7 | BOTH | Read scope | `select` as client, then as admin | Client 0 rows; admin sees rows |
| H1 | BOTH | Forced failure, app path | `recordAuditOrLog` with a non-UUID actor | Result code `CRM_AUDIT_WRITE_FAILED`, no audit row, exactly one health row with code, tenant and the Postgres message |
| H2 | BOTH | Forced failure, SQL function | Trigger on `audit_log` insert for tenant A, then a client theme or contact delete | RPC error, business row unchanged, no audit row, exactly one health row |
| H3 | BOTH | Dedupe | Repeat H1 while the first row is unresolved | Still one open row, `occurrences = 2` |
| H4 | BOTH | Health visibility | Client `select` on `health_events` | 0 rows |
| H5 | BOTH | Platform failure scope | Failed audit with no tenant | One row with `tenant_id = null` |

## 7. SQL by group

Substitute the fixture ids (`<client-id>`, `<admin-id>`, `<tenant-a>`, `<tenant-b>`) before running. psql does not interpolate `:<var>` inside dollar-quoted blocks, so these blocks carry literals.

### 7.1 Client denial, forged values (F1 to F4, D1, D7)

```sql
begin;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '<client-id>', 'role', 'authenticated')::text,
  true
);
set local role authenticated;

do $case$
declare visible bigint;
begin
  begin
    insert into public.audit_log (tenant_id, actor_id, actor_role, action)
    values ('<tenant-a>', '<client-id>', 'client_admin', 'matrix.forged.self');
    raise exception 'F1 FAIL: client insert was allowed';
  exception when insufficient_privilege then
    raise notice 'F1 PASS: %', sqlerrm;
  end;

  begin
    insert into public.audit_log (tenant_id, actor_id, actor_role, action)
    values ('<tenant-b>', '<client-id>', 'client_admin', 'matrix.forged.other');
    raise exception 'F2 FAIL: cross-tenant insert was allowed';
  exception when insufficient_privilege then
    raise notice 'F2 PASS: %', sqlerrm;
  end;

  begin
    insert into public.audit_log (tenant_id, actor_id, actor_role, action)
    values ('<tenant-a>', '<admin-id>', 'praxis_admin', 'matrix.forged.admin');
    raise exception 'F3 FAIL: forged actor was allowed';
  exception when insufficient_privilege then
    raise notice 'F3 PASS: %', sqlerrm;
  end;

  begin
    perform public.audit_log_insert(
      '<tenant-a>', '<client-id>', 'client_admin', 'matrix.forged.rpc',
      null, null, '{}'::jsonb
    );
    raise exception 'F4 FAIL: client called the writer';
  exception when insufficient_privilege then
    raise notice 'F4 PASS: %', sqlerrm;
  end;

  select count(*) into visible from public.audit_log;
  raise notice 'D7 client visible audit rows=% (expected 0)', visible;
end
$case$;
rollback;
```

D1 is the same statement as F1, read from the grant angle: in P2 the error becomes `permission denied for table audit_log` because the INSERT grant is gone.

### 7.2 Anonymous (D2)

```sql
begin;
set local role anon;
do $case$ begin
  insert into public.audit_log (actor_id, actor_role, action)
  values ('<client-id>', 'client_admin', 'matrix.anon');
  raise exception 'D2 FAIL: anonymous insert was allowed';
exception when insufficient_privilege then
  raise notice 'D2 PASS: %', sqlerrm;
end $case$;
rollback;
```

### 7.3 Service-role writer and direct insert (A4, D3)

```sql
begin;
set local role service_role;
do $case$
declare written public.audit_log;
begin
  written := public.audit_log_insert(
    '<tenant-a>', '<admin-id>', 'praxis_admin', 'matrix.service.rpc',
    'tenant', '<tenant-a>', '{"probe": true}'::jsonb
  );
  if written.id is null then
    raise exception 'A4 FAIL: no row returned';
  end if;
  raise notice 'A4 PASS: id=% tenant=%', written.id, written.tenant_id;

  insert into public.audit_log (tenant_id, actor_id, actor_role, action)
  values ('<tenant-a>', '<admin-id>', 'praxis_admin', 'matrix.service.direct');
  raise notice 'D3 PASS in P1: direct insert allowed; P2 must raise instead';
end
$case$;
rollback;
```

### 7.4 Append-only today (D4, D5, D6)

`authenticated` has no UPDATE or DELETE grant, so those fail at the privilege check. `TRUNCATE` is granted today, which is the known gap. Keep every case inside the transaction so the table is untouched.

```sql
begin;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '<client-id>', 'role', 'authenticated')::text,
  true
);
set local role authenticated;
do $case$
declare changed bigint;
begin
  begin
    update public.audit_log set action = 'matrix.tampered' where action = 'matrix.probe';
    get diagnostics changed = row_count;
    raise exception 'D4 FAIL: client update touched % rows', changed;
  exception when insufficient_privilege then
    raise notice 'D4 PASS update: %', sqlerrm;
  end;

  begin
    delete from public.audit_log where action = 'matrix.probe';
    raise exception 'D4 FAIL: client delete was allowed';
  exception when insufficient_privilege then
    raise notice 'D4 PASS delete: %', sqlerrm;
  end;

  begin
    truncate public.audit_log;
    raise notice 'D5 FAIL (P1 known gap): client truncate allowed';
  exception when insufficient_privilege then
    raise notice 'D5 PASS: %', sqlerrm;
  end;
end
$case$;
rollback;

begin;
set local role service_role;
do $case$ begin
  begin
    truncate public.audit_log;
    raise notice 'D6 FAIL (P1 known gap): service_role truncate allowed';
  exception when insufficient_privilege then
    raise notice 'D6 PASS: %', sqlerrm;
  end;
end $case$;
rollback;
```

### 7.5 Forced failure on the app path (H1, H3, H4, H5)

Run through the real helper with a throwaway session, because the failure is caught and logged by `recordAuditOrLog`:

```ts
const forced = await recordAuditOrLog({
  tenantId: tenantA,
  actorId: "not-a-uuid",
  actorRole: "system",
  action: "matrix.forced.failure",
});
// forced.ok === false
// forced.error.code === "CRM_AUDIT_WRITE_FAILED"
```

```sql
-- H1: exactly one row, with the Postgres message in detail
select id, code, tenant_id, occurrences, resolved_at, detail
  from public.health_events
 where code = 'CRM_AUDIT_WRITE_FAILED'
   and tenant_id = '<tenant-a>';

-- H3: run the same call again while the row is unresolved
-- still one row, occurrences = 2

-- H4: the client cannot read any of it
begin;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '<client-id>', 'role', 'authenticated')::text,
  true
);
set local role authenticated;
select count(*) as client_visible_health from public.health_events;  -- 0
rollback;
```

H5 repeats the call with `tenantId` omitted and expects one row where `tenant_id is null`.

### 7.6 Forced failure inside a SQL function (H2)

```sql
create or replace function public.matrix_block_audit()
returns trigger
language plpgsql
as $fn$
begin
  if new.tenant_id = '<tenant-a>' then
    raise exception 'matrix: audit insert blocked';
  end if;
  return new;
end
$fn$;

create trigger matrix_block_audit
before insert on public.audit_log
for each row execute function public.matrix_block_audit();
```

As the client, call `set_tenant_theme` or `set_tenant_contact_deleted`. Expected: the RPC fails with the audit code, the business row is unchanged (the function's transaction rolls back), no audit row exists, and exactly one health row exists for the tenant. Then:

```sql
drop trigger if exists matrix_block_audit on public.audit_log;
drop function if exists public.matrix_block_audit();
```

### 7.7 Cleanup

`audit_log` has no DELETE grant for the API roles, so cleanup uses a direct database connection as the owner.

```sql
drop trigger if exists matrix_block_audit on public.audit_log;
drop function if exists public.matrix_block_audit();
delete from public.health_events where tenant_id in ('<tenant-a>', '<tenant-b>');
delete from public.audit_log
 where tenant_id in ('<tenant-a>', '<tenant-b>')
    or action like 'matrix.%';
delete from public.tenants where slug in ('matrix-a', 'matrix-b');
```

Delete the auth users last through the Admin API; their profiles cascade.

## 8. Exit criteria

**P1 exit (met on 29 Nov 2026):** S1, S2, S3, A1, A2, A3, A4, F1, F2, F3, F4, D1, D2, D4, D7 and H1 to H5 pass. F6, the D3 denial, D5 and D6 are recorded gaps, not passes.

**P2 exit:** every case passes, including F6, the D3 denial, D5 and D6. Plus:

```sql
select
  has_table_privilege('authenticated', 'public.audit_log', 'INSERT') as auth_insert,
  has_table_privilege('anon',          'public.audit_log', 'INSERT') as anon_insert,
  has_table_privilege('service_role',  'public.audit_log', 'INSERT') as service_insert,
  has_table_privilege('authenticated', 'public.audit_log', 'TRUNCATE') as auth_truncate,
  has_table_privilege('service_role',  'public.audit_log', 'UPDATE') as service_update,
  (select count(*) from pg_policies
    where schemaname = 'public' and tablename = 'audit_log' and cmd = 'INSERT') as insert_policies;
-- all false, insert_policies = 0
```

S1 to S3, A1 to A4 and H1 to H5 must still pass after the revoke, which is the proof that the only writers left are the RPC and the definer functions.

## 9. Findings carried into Phase 2

1. Phase 2 as written revokes INSERT only. That is not enough: `authenticated` holds TRUNCATE, REFERENCES and TRIGGER on `audit_log`, and `service_role` holds UPDATE, DELETE and TRUNCATE. Until those are revoked, invariant I5 fails and the trail can be erased by a client session.
2. The insert policy can be dropped only after the grants are gone; until then a `praxis_admin` session can still write any actor or tenant directly (F6).
3. Errors raised by PostgREST while casting RPC arguments (a non-UUID actor id) never reach the function body, so the SQL exception handler does not mark them. They still surface under `CRM_AUDIT_WRITE_FAILED` through the helper's fallback code, with the Postgres message in `detail` (verified in D-073).
