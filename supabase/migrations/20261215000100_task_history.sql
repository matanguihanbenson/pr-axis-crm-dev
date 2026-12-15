create table public.task_history (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  kind text not null check (kind in ('created', 'assigned', 'edited', 'completed', 'reopened')),
  occurred_at timestamptz not null,
  actor_id uuid,
  actor_label text not null,
  previous_owner_label text,
  owner_label text,
  changes jsonb not null default '{}'::jsonb
);

create index task_history_tenant_date on public.task_history (tenant_id, occurred_at desc, id desc);
create index task_history_task_date on public.task_history (tenant_id, task_id, occurred_at desc, id desc);
alter table public.task_history enable row level security;
revoke all on public.task_history from public, anon, authenticated;
grant select on public.task_history to authenticated;
grant select on public.task_history to service_role;
create policy task_history_tenant_read on public.task_history for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

-- Snapshot names so a later rename or a removed membership cannot rewrite attribution.
create function public.record_task_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  happened timestamptz := clock_timestamp();
  actor_name text;
  previous_name text;
  owner_name text;
  edited jsonb := '{}'::jsonb;
begin
  if tg_op = 'UPDATE' then
    if old.title is distinct from new.title then
      edited := edited || jsonb_build_object('title', jsonb_build_array(old.title, new.title));
    end if;
    if old.due_date is distinct from new.due_date then
      edited := edited || jsonb_build_object('due', jsonb_build_array(old.due_date, new.due_date));
    end if;
    -- Notes can contain private information. Track the change without keeping old copies.
    if old.note is distinct from new.note then
      edited := edited || jsonb_build_object('note', true);
    end if;
    if (old.contact_id, old.company_id, old.opportunity_id) is distinct from
       (new.contact_id, new.company_id, new.opportunity_id) then
      edited := edited || jsonb_build_object('target', true);
    end if;
    if edited = '{}'::jsonb and old.owner is not distinct from new.owner and old.status = new.status then
      return new;
    end if;
  end if;

  select
    max(label) filter (where user_id = actor),
    max(label) filter (where user_id = old.owner),
    max(label) filter (where user_id = new.owner)
  into actor_name, previous_name, owner_name
  from (
    select m.user_id, coalesce(nullif(btrim(p.full_name), ''), p.email) as label
    from public.tenant_members m join public.profiles p on p.id = m.user_id
    where m.tenant_id = new.tenant_id and m.user_id in (actor, old.owner, new.owner)
  ) members;

  insert into public.task_history
    (tenant_id, task_id, kind, occurred_at, actor_id, actor_label, previous_owner_label, owner_label, changes)
  select new.tenant_id, new.id, event.kind, happened, actor,
    case when actor is null then 'System' else coalesce(actor_name, 'Former member') end,
    case when event.kind = 'assigned' and old.owner is not null then coalesce(previous_name, 'Former member') end,
    case when event.kind = 'assigned' and new.owner is not null then coalesce(owner_name, 'Former member') end,
    case when event.kind = 'edited' then edited else '{}'::jsonb end
  from (values
    (1, 'created', tg_op = 'INSERT'),
    (2, 'edited', edited <> '{}'::jsonb),
    (3, 'assigned', old.owner is distinct from new.owner),
    (4, 'completed', new.status = 'done' and old.status is distinct from new.status),
    (5, 'reopened', old.status = 'done' and new.status = 'open')
  ) as event(seq, kind, applies)
  where event.applies order by event.seq;
  return new;
end
$$;

revoke all on function public.record_task_history() from public, anon, authenticated;
create trigger tasks_record_history after insert or update on public.tasks
for each row execute function public.record_task_history();

-- The previous model retained only these dates. The owner may not have performed either action.
insert into public.task_history (tenant_id, task_id, kind, occurred_at, actor_label)
select t.tenant_id, t.id, event.kind, event.at_time, 'Unknown (before history tracking)'
from public.tasks t
cross join lateral (values ('created', t.created_at), ('completed', t.done_at)) as event(kind, at_time)
where event.at_time is not null;

notify pgrst, 'reload schema';
