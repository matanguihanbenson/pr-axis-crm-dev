"use server";

import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { CONTACTS_PAGE_SIZE, type ArchivedContactsQuery, type ContactsListData } from "@/lib/contacts-list";
import { countContacts, listContacts } from "@/lib/db/contacts";
import { AppError, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

const archivedContactsQuery = z.object({
  q: z.string().trim().max(500),
  page: z.number().int().positive().max(1_000_000),
});

/** One page of archived contacts, tenant-scoped and separate from active people. */
export async function loadArchivedContactsPageAction(
  input: ArchivedContactsQuery,
): Promise<{ ok: true; data: ContactsListData } | { ok: false; error: string }> {
  const parsed = archivedContactsQuery.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the search and try again." };

  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    await requireFeatureEnabled(tenantId, "core_crm", "contacts");

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const page = parsed.data.page;
    const visibility = { onlyArchived: true as const };
    const filters = {
      ...visibility,
      search: parsed.data.q || undefined,
    };
    const [contacts, total, allTotal] = await Promise.all([
      listContacts(supabase, tenantId, {
        ...filters,
        limit: CONTACTS_PAGE_SIZE,
        offset: (page - 1) * CONTACTS_PAGE_SIZE,
      }),
      countContacts(supabase, tenantId, filters),
      countContacts(supabase, tenantId, visibility),
    ]);
    if (!contacts.ok) throw contacts.error;
    if (!total.ok) throw total.error;
    if (!allTotal.ok) throw allTotal.error;

    return { ok: true, data: { rows: contacts.data, total: total.data, allTotal: allTotal.data } };
  } catch (cause) {
    const error = toAppError(cause, "CRM_DATA_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "contacts" },
        "Archived contacts could not load. Try again.",
      ),
    };
  }
}
