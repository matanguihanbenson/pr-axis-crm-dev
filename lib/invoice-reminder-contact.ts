import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "@/lib/db/result";
import { contactReminderRefusal } from "@/lib/invoice-reminders";

export type InvoiceReminderContact = {
  email: string | null;
  tags: string[];
  refusal: string | null;
};

/**
 * One contact read for invoice reminders: the email on file and the plain
 * refusal for a missing address, bounced tag or unsubscribed tag.
 */
export async function readInvoiceReminderContact(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string | null,
): Promise<Result<InvoiceReminderContact>> {
  if (!contactId) {
    return {
      ok: true,
      data: { email: null, tags: [], refusal: contactReminderRefusal({ email: null }) },
    };
  }
  const result = await query<{ email: string | null; tags: string[] | null } | null>(() =>
    supabase
      .from("contacts")
      .select("email, tags")
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .maybeSingle(),
  );
  if (!result.ok) return result;
  const email = result.data?.email?.trim() || null;
  const tags = Array.isArray(result.data?.tags)
    ? result.data.tags.filter((tag): tag is string => typeof tag === "string")
    : [];
  return {
    ok: true,
    data: { email, tags, refusal: contactReminderRefusal({ email, tags }) },
  };
}
