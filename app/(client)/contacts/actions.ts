"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { createCompany, setContactCompany } from "@/lib/db/companies";
import { createPerson, setContactDeleted, updateContact } from "@/lib/db/contacts";
import { checkWrites, listFieldDefs, saveRecordFields } from "@/lib/db/custom-fields";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";
import { contactInputSchema, firstIssue } from "@/lib/utils/validation";
import { personFieldErrors } from "@/lib/people";
import type { ContactFormState } from "@/lib/forms/states";

/** A typed company name is linked to the contact, and reused when it exists. */
async function applyCompany(
  supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>,
  tenantId: string,
  contactId: string,
  companyName: string | null,
): Promise<void> {
  if (companyName === null) {
    await setContactCompany(supabase, tenantId, contactId, null);
    return;
  }
  const company = await createCompany(supabase, tenantId, { name: companyName });
  if (company.ok) {
    await setContactCompany(supabase, tenantId, contactId, company.data.company.id);
  }
}

async function context() {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  if (!can(session.data.role, "contacts.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot write contacts" } });
  }
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

/**
 * The session or role failure that stopped a contact action before it wrote.
 * Anything else is a real crash and keeps travelling.
 */
async function contactCatch(cause: unknown, fallbackCopy: string): Promise<string> {
  if (!(cause instanceof AppError)) throw cause;
  await failAction(cause, { module: "contacts" });
  return cause.code === "CRM_UNAUTHORIZED" ? userMessage(cause.code) : fallbackCopy;
}

export type CreatePersonResult = {
  error: string | null;
  created?: boolean;
  duplicate?: { id: string; name: string; lifecycle: string; matchedOn: "phone" | "email" };
  companyError?: string;
};

/** Add person: one press, the same duplicate rule as Add lead. */
export async function createPersonAction(input: {
  name: string;
  phone: string;
  email: string;
  company: string;
  /** Add anyway: the owner chose the second row. */
  allowDuplicate?: boolean;
}): Promise<CreatePersonResult> {
  try {
    const { session, supabase } = await context();
    const name = input.name.trim();
    const phone = input.phone.trim();
    const email = input.email.trim();
    const company = input.company.trim();

    if (name.length > 120 || phone.length > 40 || email.length > 200 || company.length > 120) {
      return { error: "Check the name, the phone and the email, then try again." };
    }
    if (Object.keys(personFieldErrors({ name, phone, email })).length > 0) {
      return { error: "Check the name, the phone and the email, then try again." };
    }

    const person = await createPerson(supabase, session.tenant.id, {
      name,
      phone: phone || null,
      email: email || null,
      allowDuplicate: input.allowDuplicate === true,
    });
    if (!person.ok) {
      await failAction(person.error, { tenantId: session.tenant.id, module: "contacts" });
      return { error: "The person was not added. Try again." };
    }
    if (!person.data.created) {
      return { error: null, created: false, duplicate: person.data.duplicate };
    }

    let companyError: string | undefined;
    if (company) {
      const linked = await createCompany(supabase, session.tenant.id, { name: company });
      const set = linked.ok
        ? await setContactCompany(supabase, session.tenant.id, person.data.id, linked.data.company.id)
        : linked;
      if (!set.ok) {
        await failAction(set.error, { tenantId: session.tenant.id, module: "contacts" });
        companyError = "The person was added, but the company was not linked.";
      }
    }

    revalidatePath("/contacts");
    revalidatePath("/companies");
    revalidatePath("/dashboard");
    return { error: null, created: true, companyError };
  } catch (cause) {
    return { error: await contactCatch(cause, "The person was not added. Try again.") };
  }
}

export async function updateContactAction(
  _previous: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  try {
    const { session, supabase } = await context();
    const contactId = String(formData.get("contactId") ?? "");
    if (!contactId) return { error: "The contact is missing from this form.", fields: {} };

    const parsed = contactInputSchema.safeParse({
      name: formData.get("name"),
      phone: formData.get("phone"),
      email: formData.get("email"),
      notes: formData.get("notes"),
      companyName: formData.get("companyName"),
    });

    if (!parsed.success) {
      return { error: firstIssue(parsed.error), fields: {} };
    }

    const defs = await listFieldDefs(supabase, session.tenant.id, "person");
    if (!defs.ok) {
      await failAction(defs.error, { tenantId: session.tenant.id, module: "contacts" });
      return { error: "The contact could not be updated. Check the fields and try again.", fields: {} };
    }
    const raw: Record<string, string> = {};
    for (const [key, value] of formData.entries()) {
      if (key.startsWith("field:") && typeof value === "string") raw[key.slice("field:".length)] = value;
    }
    const writes = checkWrites(defs.data.active, raw);
    if (!writes.ok) return { error: writes.error.message, fields: {} };

    const result = await updateContact(supabase, session.tenant.id, contactId, {
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      notes: parsed.data.notes,
    });

    if (!result.ok) {
      await failAction(result.error, { tenantId: session.tenant.id, module: "contacts" });
      return { error: "The contact could not be updated. Check the fields and try again.", fields: {} };
    }

    if (formData.has("companyName")) {
      await applyCompany(supabase, session.tenant.id, contactId, parsed.data.companyName);
    }

    if (writes.data.length) {
      const saved = await saveRecordFields(supabase, session.tenant.id, writes.data, contactId);
      if (!saved.ok) {
        await failAction(saved.error, { tenantId: session.tenant.id, module: "contacts" });
        return { error: "The contact was saved, but a field value was not. Try again.", fields: {} };
      }
    }

    revalidatePath("/contacts");
    revalidatePath(`/contacts/${contactId}`);
    revalidatePath("/pipeline");
    return { error: null, fields: {} };
  } catch (cause) {
    return {
      error: await contactCatch(
        cause,
        "The contact could not be updated. Check the fields and try again.",
      ),
      fields: {},
    };
  }
}

export async function setContactDeletedAction(
  formData: FormData,
): Promise<{ error: string | null }> {
  try {
    const { session, supabase } = await context();
    const contactId = String(formData.get("contactId") ?? "");
    const deleted = formData.get("deleted") === "true";
    if (!contactId) {
      const error = new AppError("CRM_VALIDATION_FAILED", { detail: { field: "contactId" } });
      return {
        error: await failAction(error, { tenantId: session.tenant.id, module: "contacts" }),
      };
    }

    const result = await setContactDeleted(supabase, session.tenant.id, contactId, deleted);
    if (!result.ok) {
      if (result.error.code !== "CRM_AUDIT_WRITE_FAILED") {
        await failAction(result.error, { tenantId: session.tenant.id, module: "contacts" });
      }
      return {
        error: "The contact could not be changed. Try again. If it keeps happening, contact pr-axis.",
      };
    }

    revalidatePath("/contacts");
    revalidatePath(`/contacts/${contactId}`);
    revalidatePath("/dashboard");
    return { error: null };
  } catch (cause) {
    return {
      error: await contactCatch(
        cause,
        "The contact could not be changed. Try again. If it keeps happening, contact pr-axis.",
      ),
    };
  }
}
