"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { recordActivity, userActor } from "@/lib/db/activity";
import { updateCompany } from "@/lib/db/companies";
import { checkWrites, listFieldDefs, saveRecordFields } from "@/lib/db/custom-fields";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

const companyEdit = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(40),
  email: z.string().trim().max(200),
  website: z.string().trim().max(200),
  fields: z.record(z.string(), z.string()).optional(),
});

export type CompanyEditResult = {
  error: string | null;
  fields?: Record<string, string>;
};

/** The company Edit form. A name is required; the rest is optional. */
export async function updateCompanyAction(
  id: string,
  input: z.infer<typeof companyEdit>,
): Promise<CompanyEditResult> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  if (!can(session.data.role, "contacts.write")) {
    return { error: "You do not have permission to change this company." };
  }

  const parsed = companyEdit.safeParse(input);
  const fields: Record<string, string> = {};
  if (!parsed.success) return { error: "Check the company name and try again." };
  if (!parsed.data.name) fields.name = "Add a company name.";
  if (parsed.data.email && !z.email().safeParse(parsed.data.email).success) {
    fields.email = "Add a full email address, like name@example.com.";
  }
  if (Object.keys(fields).length > 0) return { error: null, fields };

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." };
  const tenantId = session.data.tenant.id;

  const defs = await listFieldDefs(supabase, tenantId, "company");
  if (!defs.ok) {
    await failAction(defs.error, { tenantId, module: "companies" });
    return { error: "The company was not saved. Nothing changed. Try again." };
  }
  const writes = checkWrites(defs.data.active, parsed.data.fields ?? {});
  if (!writes.ok) return { error: writes.error.message };

  const result = await updateCompany(supabase, tenantId, id, {
    name: parsed.data.name,
    phone: parsed.data.phone || null,
    email: parsed.data.email.toLowerCase() || null,
    website: parsed.data.website || null,
  });
  if (!result.ok) {
    await failAction(result.error, { tenantId, module: "companies" });
    return { error: result.error.code === "CRM_VALIDATION_FAILED" ? "Check the company name and try again." : "The company was not saved. Nothing changed. Try again." };
  }
  if (writes.data.length) {
    const saved = await saveRecordFields(supabase, tenantId, writes.data, id);
    if (!saved.ok) {
      await failAction(saved.error, { tenantId, module: "companies" });
      return { error: "The company was saved, but a field value was not. Try again." };
    }
  }

  await recordActivity({
    tenantId,
    actor: userActor(session.data),
    action: "company.updated",
    targetType: "company",
    targetLabel: parsed.data.name,
    targetId: id,
  });

  revalidatePath("/companies");
  revalidatePath(`/companies/${id}`);
  return { error: null };
}
