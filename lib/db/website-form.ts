import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { CLIENT_LINK_ACTOR, recordActivity } from "@/lib/db/activity";
import { createLead } from "@/lib/db/contacts";
import { query, type Result } from "@/lib/db/result";
import { AppError } from "@/lib/errors";
import {
  isWebsiteFormPageName,
  isWebsiteFormToken,
  pageNameProblem,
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
  // The same rules as the save, so a name that could not be saved never opens a
  // page, and an app path such as /book/admin stays closed.
  if (!isWebsiteFormPageName(pageName) || pageNameProblem(pageName)) {
    return { ok: true, data: null };
  }

  // The saved page name wins. An empty one falls back to the business link
  // name, so a link shared before the page name existed still opens.
  // This service-role read is the whole permission: the public form has no
  // sign-in, so the page name and its token decide which one business opens.
  const rows = await query<Array<BusinessRow & { form_token: string | null; form_page_name: string | null; slug: string | null }>>(
    () =>
      admin
        .from("tenants")
        .select(`${BUSINESS_SELECT}, form_token, form_page_name, slug`)
        .eq("status", "active")
        .not("form_token", "is", null)
        .or(`form_page_name.eq.${pageName},slug.eq.${pageName}`)
        .limit(5),
  );
  if (!rows.ok) return rows;
  const list = rows.data ?? [];
  const row =
    list.find((entry) => entry.form_page_name === pageName) ??
    list.find((entry) => !entry.form_page_name && entry.slug === pageName);
  if (!row?.form_token) return { ok: true, data: null };

  return {
    ok: true,
    data: {
      id: row.id,
      businessName: row.business_name,
      logoUrl: row.logo_url,
      timeZone: row.timezone ?? "Asia/Manila",
      token: row.form_token,
    },
  };
}

/** The saved page name of one business, or null when it uses the fallback. */
export async function readWebsiteFormPageName(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<string | null>> {
  const row = await query<{ form_page_name: string | null } | null>(() =>
    client.from("tenants").select("form_page_name").eq("id", tenantId).maybeSingle(),
  );
  if (!row.ok) return row;
  return { ok: true, data: row.data?.form_page_name ?? null };
}

/** One name per business: the unique index refuses a name another business has. */
export async function saveWebsiteFormPageName(
  client: SupabaseClient,
  tenantId: string,
  pageName: string | null,
): Promise<Result<string | null>> {
  return query<string | null>(async () => {
    const { data, error } = await client
      .from("tenants")
      .update({ form_page_name: pageName })
      .eq("id", tenantId)
      .select("form_page_name");
    if (error) {
      if (error.code === "23505") {
        return {
          data: null,
          error: new AppError("CRM_VALIDATION_FAILED", {
            detail: { reason: "page_name_taken" },
          }),
        };
      }
      return { data: null, error };
    }
    const row = (data ?? [])[0] as { form_page_name: string | null } | undefined;
    return { data: row?.form_page_name ?? null, error: null };
  });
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

/** The lead a submission made or touched, for the notice that follows it. */
export type WebsiteFormSaved = {
  created: boolean;
  leadId: string;
  leadName: string;
  leadEmail: string;
  leadNote: string | null;
};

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
): Promise<Result<WebsiteFormSaved>> {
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
    return {
      ok: true,
      data: {
        created: true,
        leadId: result.data.contact.id,
        leadName: result.data.contact.name,
        leadEmail: input.email,
        leadNote: input.message,
      },
    };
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
  return {
    ok: true,
    data: {
      created: false,
      leadId: contact.id,
      leadName: contact.name,
      leadEmail: input.email,
      leadNote: input.message,
    },
  };
}
