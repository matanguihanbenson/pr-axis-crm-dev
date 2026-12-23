-- A customer's acceptance of one quote: the name they typed, the signature they
-- drew or typed, and the instant they accepted. One row per quote, so the
-- printed sheet and the business's quote page can show who accepted and when.
-- The public page has no session, so the one write path is a security definer
-- function that checks the token, the open state and the end date, and inserts
-- the signature and flips the quote in one transaction.

create table if not exists public.quote_signatures (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null unique references public.quotes (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  signer_name text not null check (length(btrim(signer_name)) between 1 and 120),
  -- A PNG or JPEG data URL drawn on the customer's device.
  signature_image text not null check (
    signature_image ~ '^data:image/(png|jpeg);base64,'
    and length(signature_image) between 32 and 400000
  ),
  accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists quote_signatures_tenant_idx on public.quote_signatures (tenant_id, accepted_at desc);

alter table public.quote_signatures enable row level security;

drop policy if exists quote_signatures_tenant_read on public.quote_signatures;
create policy quote_signatures_tenant_read on public.quote_signatures
  for select to authenticated
  using (tenant_id = public.app_current_tenant_id());

revoke all on public.quote_signatures from public, anon, authenticated;
grant select on public.quote_signatures to authenticated;
grant all on public.quote_signatures to service_role;

create or replace function public.accept_quote_with_signature(
  p_token text,
  p_signer_name text,
  p_signature_image text,
  p_now timestamptz,
  p_today date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes;
  v_name text := btrim(coalesce(p_signer_name, ''));
  v_image text := coalesce(p_signature_image, '');
  v_inserted uuid;
begin
  if p_token is null or length(btrim(p_token)) = 0 then
    return jsonb_build_object('ok', false, 'state', 'unknown');
  end if;
  if v_name = '' then
    return jsonb_build_object('ok', false, 'state', 'name_required');
  end if;
  if v_image !~ '^data:image/(png|jpeg);base64,' or length(v_image) > 400000 then
    return jsonb_build_object('ok', false, 'state', 'signature_required');
  end if;

  select * into v_quote
  from public.quotes
  where token = p_token
  for update;

  if v_quote.id is null then
    return jsonb_build_object('ok', false, 'state', 'unknown');
  end if;
  if v_quote.status in ('accepted', 'declined') or v_quote.token_used_at is not null then
    return jsonb_build_object('ok', false, 'state', 'used');
  end if;
  if v_quote.status <> 'sent' then
    return jsonb_build_object('ok', false, 'state', 'unknown');
  end if;
  if v_quote.valid_until is not null and v_quote.valid_until < p_today then
    return jsonb_build_object('ok', false, 'state', 'ended');
  end if;

  insert into public.quote_signatures (
    quote_id, tenant_id, signer_name, signature_image, accepted_at
  )
  values (v_quote.id, v_quote.tenant_id, v_name, v_image, p_now)
  on conflict (quote_id) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    return jsonb_build_object('ok', false, 'state', 'used');
  end if;

  update public.quotes
  set status = 'accepted',
      decided_at = p_now,
      token_used_at = p_now,
      answer_source = 'customer',
      updated_at = p_now
  where id = v_quote.id;

  return jsonb_build_object(
    'ok', true,
    'state', 'saved',
    'quote_id', v_quote.id,
    'tenant_id', v_quote.tenant_id,
    'contact_id', v_quote.contact_id
  );
end
$$;

revoke all on function public.accept_quote_with_signature(text, text, text, timestamptz, date)
  from public, anon, authenticated;
grant execute on function public.accept_quote_with_signature(text, text, text, timestamptz, date)
  to service_role;

notify pgrst, 'reload schema';
