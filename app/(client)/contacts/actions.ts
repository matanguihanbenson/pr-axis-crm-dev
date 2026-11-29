"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  createContact,
  setContactDeleted,
  updateContact,
} from "@/lib/db/contacts";
import { AppError, userMessage } from "@/lib/errors";
import { logActionFailure } from "@/lib/errors/log";
import { triggerNewContact, triggerNewInquiry } from "@/lib/n8n/triggers";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { contactInputSchema, firstIssue } from "@/lib/utils/validation";
import type { ContactFormState } from "@/lib/forms/states";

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
    });

    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        fields[key] ??= issue.message;
      }
      return { error: firstIssue(parsed.error), fields };
    }

    const result = await createContact(supabase, session.tenant.id, {
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      source: parsed.data.source,
      stage: parsed.data.stage,
      notes: parsed.data.notes,
    });

    if (!result.ok) {
      await logActionFailure(result.error, { tenantId: session.tenant.id, module: "contacts" });
      return {
        error: "The contact could not be saved. Check the name and phone, then try again.",
        fields: {},
      };
    }

    // Only inbound sources start an automation. A person the client typed in,
    // or an imported list, must never receive an instant reply.
    const admin = getAdminSupabase();
    if (admin && parsed.data.source === "form") {
      await triggerNewInquiry(admin, session.tenant.id, result.data.id);
    } else if (admin && parsed.data.source === "webchat") {
      await triggerNewContact(admin, session.tenant.id, result.data.id);
    }

    revalidatePath("/contacts");
    revalidatePath("/dashboard");
    redirect(`/contacts/${result.data.id}`);
  } catch (cause) {
    if (cause instanceof AppError) {
      await logActionFailure(cause, { module: "contacts" });
      return {
        error:
          cause.code === "CRM_UNAUTHORIZED"
            ? userMessage(cause.code)
            : "The contact could not be saved. Check the name and phone, then try again.",
        fields: {},
      };
    }
    throw cause;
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
      await logActionFailure(result.error, { tenantId: session.tenant.id, module: "contacts" });
      return { error: "The contact could not be updated. Check the fields and try again.", fields: {} };
    }

    revalidatePath("/contacts");
    revalidatePath(`/contacts/${contactId}`);
    return { error: null, fields: {} };
  } catch (cause) {
    if (cause instanceof AppError) {
      await logActionFailure(cause, { module: "contacts" });
      return {
        error:
          cause.code === "CRM_UNAUTHORIZED"
            ? userMessage(cause.code)
            : "The contact could not be updated. Check the fields and try again.",
        fields: {},
      };
    }
    throw cause;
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
      await logActionFailure(error, { tenantId: session.tenant.id, module: "contacts" });
      return { error: userMessage(error.code) };
    }

    const result = await setContactDeleted(supabase, session.tenant.id, contactId, deleted);
    if (!result.ok) {
      if (result.error.code !== "CRM_AUDIT_WRITE_FAILED") {
        await logActionFailure(result.error, { tenantId: session.tenant.id, module: "contacts" });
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
    if (cause instanceof AppError) {
      await logActionFailure(cause, { module: "contacts" });
      return {
        error:
          cause.code === "CRM_UNAUTHORIZED"
            ? userMessage(cause.code)
            : "The contact could not be changed. Try again. If it keeps happening, contact pr-axis.",
      };
    }
    throw cause;
  }
}
