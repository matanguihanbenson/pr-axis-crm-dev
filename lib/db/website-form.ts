import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { CLIENT_LINK_ACTOR, recordActivity } from "@/lib/db/activity";
import { createLead } from "@/lib/db/contacts";
import { query, type Result } from "@/lib/db/result";
import {
  isWebsiteFormPageName,
  isWebsiteFormToken,
  websiteFormNote,
} from "@/lib/website-form";

export type WebsiteFormBusiness = {
  id: string;
  businessName: string;
  logoUrl: string | null;
  timeZone: string;
};

type BusinessRow = {
  id: string;
  business_name: string;
  logo_url: string | null;
  timezone: string | null;
};

const BUSINESS_SELECT = "id, business_name, logo_url, timezone";

/**
 * The business a form token names. The token is the whole permission, so this
 * read runs with the service role client. A wrong, off or inactive business
 * reads as nothing, and the caller never names a business itself.
 */
export async function getWebsiteFormBusiness(
  admin: SupabaseClient,
  token: string,
): Promise<Result<WebsiteFormBusiness | null>> {
  if (!isWebsiteFormToken(token)) return { ok: true, data: null };

  const row = await query<BusinessRow | null>(() =>
    admin
      .from("tenants")
      .select(BUSINESS_SELECT)
      .eq("form_token", token)
      .eq("status", "active")
      .maybeSingle<BusinessRow>(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: true, data: null };

  return {
    ok: true,
    data: {
      id: row.data.id,
      businessName: row.data.business_name,
      logoUrl: row.data.logo_url,
      timeZone: row.data.timezone ?? "Asia/Manila",
    },
  };
}

/**
 * The business a page name names, with the token its form posts. A page that is
 * off has no token, so it reads as nothing and no record is exposed.
 */
export async function getWebsiteFormBusinessByPageName(
  admin: SupabaseClient,
  pageName: string,
): Promise<Result<(WebsiteFormBusiness & { token: string }) | null>> {
  if (!isWebsiteFormPageName(pageName)) return { ok: true, data: null };

  const row = await query<BusinessRow & { form_token: string | null } | null>(() =>
    admin
      .from("tenants")
      .select(`${BUSINESS_SELECT}, form_token`)
      .eq("slug", pageName)
      .eq("status", "active")
      .not("form_token", "is", null)
      .maybeSingle(),
  );
  if (!row.ok) return row;
  if (!row.data?.form_token) return { ok: true, data: null };

  return {
    ok: true,
    data: {
      id: row.data.id,
      businessName: row.data.business_name,
      logoUrl: row.data.logo_url,
      timeZone: row.data.timezone ?? "Asia/Manila",
      token: row.data.form_token,
    },
  };
}

/** The saved token of one business, or null. */
export async function getWebsiteFormToken(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<string | null>> {
  const row = await query<{ form_token: string | null } | null>(() =>
    client.from("tenants").select("form_token").eq("id", tenantId).maybeSingle(),
  );
  if (!row.ok) return row;
  return { ok: true, data: row.data?.form_token ?? null };
}

/** Keep the saved token, or claim a new one. A second press reuses the first. */
export async function saveWebsiteFormToken(
  client: SupabaseClient,
  tenantId: string,
  token: string,
): Promise<Result<string | null>> {
  const written = await query<string | null>(async () => {
    const { data, error } = await client
      .from("tenants")
      .update({ form_token: token })
      .eq("id", tenantId)
      .is("form_token", null)
      .select("form_token");
    if (error) return { data: null, error };
    const row = (data ?? [])[0] as { form_token: string | null } | undefined;
    return { data: row?.form_token ?? null, error: null };
  });
  if (!written.ok) return written;
  if (written.data) return { ok: true, data: written.data };
  return getWebsiteFormToken(client, tenantId);
}

/** Turn the form off: the old token stops matching, and nothing else moves. */
export async function clearWebsiteFormToken(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<boolean>> {
  return query<boolean>(async () => {
    const { data, error } = await client
      .from("tenants")
      .update({ form_token: null })
      .eq("id", tenantId)
      .select("id");
    if (error) return { data: null, error };
    return { data: (data?.length ?? 0) === 1, error: null };
  });
}

export type WebsiteFormSubmit = {
  name: string;
  email: string;
  phone: string | null;
  message: string | null;
  /** `form` is the embed on a website, `booking_page` is the public page. */
  source?: "form" | "booking_page";
};

/**
 * One message becomes one lead through the lead writer every other intake uses.
 * A person already on the list is not added twice: their last touch moves, so
 * the owner sees the message on the same record.
 */
export async function submitWebsiteForm(
  admin: SupabaseClient,
  tenantId: string,
  input: WebsiteFormSubmit,
): Promise<Result<{ created: boolean }>> {
  const result = await createLead(admin, tenantId, {
    name: input.name,
    phone: input.phone ?? "",
    email: input.email,
    source: input.source ?? "form",
    notes: websiteFormNote(input.message),
  });
  if (!result.ok) return result;
  if (result.data.created) {
    // The form is one event, whether or not the person was already known, so
    // the created lead does not also write its own row.
    await recordActivity({
      tenantId,
      actor: CLIENT_LINK_ACTOR,
      action: "form.submitted",
      targetType: "lead",
      targetLabel: result.data.contact.name,
      targetId: result.data.contact.id,
    });
    return { ok: true, data: { created: true } };
  }

  const contact = result.data.duplicate;
  const touched = await query<boolean>(async () => {
    const { data, error } = await admin
      .from("contacts")
      .update({ last_activity_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", contact.id)
      .select("id");
    if (error) return { data: null, error };
    return { data: (data?.length ?? 0) === 1, error: null };
  });
  if (!touched.ok) return touched;

  await recordActivity({
    tenantId,
    actor: CLIENT_LINK_ACTOR,
    action: "form.submitted",
    targetType: "lead",
    targetLabel: contact.name,
    targetId: contact.id,
    reason: "Website form message",
  });
  return { ok: true, data: { created: false } };
}
