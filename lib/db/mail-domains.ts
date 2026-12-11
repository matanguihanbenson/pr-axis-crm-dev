import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

export type SendingDomainState = "not_checked" | "checking" | "verified" | "failed";

export type SendingDomainRow = {
  id: string;
  tenant_id: string;
  domain: string;
  state: SendingDomainState;
  dkim_selector: string;
  dkim_public_key: string;
  spf_ok: boolean;
  dkim_ok: boolean;
  dmarc_ok: boolean;
  last_error: string | null;
  last_checked_at: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
};

export async function readSendingDomain(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<SendingDomainRow | null>> {
  return query<SendingDomainRow | null>(() =>
    admin
      .from("mail_sending_domains")
      .select("*")
      .eq("tenant_id", tenantId)
      .maybeSingle<SendingDomainRow>(),
  );
}

/**
 * One domain per tenant. Saving a domain always resets the result, because a
 * new name has not been checked even when the old one passed.
 */
export async function saveSendingDomain(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    domain: string;
    dkimSelector: string;
    dkimPublicKey: string;
  },
): Promise<Result<SendingDomainRow>> {
  return query<SendingDomainRow>(() =>
    admin
      .from("mail_sending_domains")
      .upsert(
        {
          tenant_id: input.tenantId,
          domain: input.domain,
          dkim_selector: input.dkimSelector,
          dkim_public_key: input.dkimPublicKey,
          state: "not_checked",
          spf_ok: false,
          dkim_ok: false,
          dmarc_ok: false,
          last_error: null,
          last_checked_at: null,
          verified_at: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "tenant_id" },
      )
      .select("*")
      .single<SendingDomainRow>(),
    "CRM_MAIL_DOMAIN_SAVE_FAILED",
  );
}

/** True means this caller took the claim and may read DNS. */
export async function claimDomainCheck(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<boolean>> {
  return query<boolean>(() =>
    admin.rpc("claim_domain_check", { p_tenant_id: tenantId }),
  );
}

export async function storeDomainCheck(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    state: "verified" | "failed";
    spf: boolean;
    dkim: boolean;
    dmarc: boolean;
    error: string | null;
    now: Date;
  },
): Promise<Result<true>> {
  const written = await query<{ id: string }[]>(() =>
    admin
      .from("mail_sending_domains")
      .update({
        state: input.state,
        spf_ok: input.spf,
        dkim_ok: input.dkim,
        dmarc_ok: input.dmarc,
        last_error: input.error,
        last_checked_at: input.now.toISOString(),
        verified_at: input.state === "verified" ? input.now.toISOString() : null,
        updated_at: input.now.toISOString(),
      })
      .eq("tenant_id", input.tenantId)
      .select("id"),
    "CRM_MAIL_DOMAIN_SAVE_FAILED",
  );
  if (!written.ok) return written;
  return { ok: true, data: true };
}
