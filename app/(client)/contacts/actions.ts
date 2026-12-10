"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { createCompany, setContactCompany } from "@/lib/db/companies";
import {
  createLead,
  setContactDeleted,
  updateContact,
} from "@/lib/db/contacts";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { triggerNewContact, triggerNewInquiry } from "@/lib/n8n/triggers";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { contactInputSchema, firstIssue } from "@/lib/utils/validation";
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

export async function createContactAction(
  _previous: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  try {
    const { session, supabase } = await context();
    const parsed = contactInputSchema.safeParse({
      name: formData.get("name"),
      phone: formData.get("phone"),
      email: formData.get("email"),
      source: formData.get("source"),
      stage: formData.get("stage"),
      notes: formData.get("notes"),
      companyName: formData.get("companyName"),
    });

    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        fields[key] ??= issue.message;
      }
      return { error: firstIssue(parsed.error), fields };
    }

    const result = await createLead(supabase, session.tenant.id, {
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      source: parsed.data.source,
      notes: parsed.data.notes,
    });

    if (!result.ok) {
      await failAction(result.error, { tenantId: session.tenant.id, module: "contacts" });
      return {
        error: "The lead could not be saved. Check the name and phone, then try again.",
        fields: {},
      };
    }

    if (!result.data.created) {
      return {
        error:
          "This person is already on your list. Open the record and add a note, so the history stays in one place.",
        fields: {},
      };
    }

    const contact = result.data.contact;
    if (parsed.data.companyName !== null) {
      await applyCompany(supabase, session.tenant.id, contact.id, parsed.data.companyName);
    }

    // Only inbound sources start an automation. A person the client typed in,
    // or an imported list, must never receive an instant reply.
    const admin = getAdminSupabase();
    if (admin && contact.source === "form") {
      await triggerNewInquiry(admin, session.tenant.id, contact.id);
    } else if (admin && String(contact.source) === "social") {
      await triggerNewContact(admin, session.tenant.id, contact.id);
    }

    revalidatePath("/contacts");
    revalidatePath("/dashboard");
    revalidatePath("/pipeline");
    redirect(`/contacts/${contact.id}`);
  } catch (cause) {
    return {
      error: await contactCatch(
        cause,
        "The contact could not be saved. Check the name and phone, then try again.",
      ),
      fields: {},
    };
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
      source: formData.get("source"),
      stage: formData.get("stage"),
      notes: formData.get("notes"),
      companyName: formData.get("companyName"),
    });

    if (!parsed.success) {
      return { error: firstIssue(parsed.error), fields: {} };
    }

    const result = await updateContact(supabase, session.tenant.id, contactId, {
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      source: parsed.data.source,
      stage: parsed.data.stage,
      notes: parsed.data.notes,
    });

    if (!result.ok) {
      await failAction(result.error, { tenantId: session.tenant.id, module: "contacts" });
      return { error: "The contact could not be updated. Check the fields and try again.", fields: {} };
    }

    if (formData.has("companyName")) {
      await applyCompany(supabase, session.tenant.id, contactId, parsed.data.companyName);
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
