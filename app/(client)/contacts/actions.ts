"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import {
  CONTACTS_PAGE_SIZE,
  CONTACT_STRIP_FILTERS,
  type ContactsListData,
  type ContactsListQuery,
} from "@/lib/contacts-list";
import { recordActivity, userActor } from "@/lib/db/activity";
import { getContactsStripSummary } from "@/lib/db/contacts-summary";
import { createCompany, setContactCompany } from "@/lib/db/companies";
import { CLIENT_PAGE, clientPageLink } from "@/lib/client-page";
import { clearClientPageToken, saveClientPageToken } from "@/lib/db/client-page";
import { countContacts, createPerson, getContact, listContacts, setContactDeleted, updateContact } from "@/lib/db/contacts";
import { checkWrites, listFieldDefs, saveRecordFields } from "@/lib/db/custom-fields";
import { AppError, toAppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";
import { contactInputSchema, firstIssue } from "@/lib/utils/validation";
import { personFieldErrors } from "@/lib/people";
import { parsePriceToCents } from "@/lib/services-words";
import type { ContactFormState } from "@/lib/forms/states";

/** A typed company name is linked to the contact, and reused when it exists. */
async function applyCompany(
  supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>,
  tenantId: string,
  contactId: string,
  companyName: string | null,
): Promise<{ id: string; name: string; created: boolean } | null> {
  if (companyName === null) {
    await setContactCompany(supabase, tenantId, contactId, null);
    return null;
  }
  const company = await createCompany(supabase, tenantId, { name: companyName });
  if (!company.ok) return null;
  await setContactCompany(supabase, tenantId, contactId, company.data.company.id);
  return { id: company.data.company.id, name: company.data.company.name, created: !company.data.existing };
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
    let createdCompany: string | null = null;
    let createdCompanyId: string | null = null;
    if (company) {
      const linked = await createCompany(supabase, session.tenant.id, { name: company });
      if (linked.ok && !linked.data.existing) {
        createdCompany = linked.data.company.name;
        createdCompanyId = linked.data.company.id;
      }
      const set = linked.ok
        ? await setContactCompany(supabase, session.tenant.id, person.data.id, linked.data.company.id)
        : linked;
      if (!set.ok) {
        await failAction(set.error, { tenantId: session.tenant.id, module: "contacts" });
        companyError = "The person was added, but the company was not linked.";
      }
    }

    await recordActivity({
      tenantId: session.tenant.id,
      actor: userActor(session),
      action: "contact.created",
      targetType: "contact",
      targetLabel: person.data.name,
      targetId: person.data.id,
    });
    if (createdCompany) {
      await recordActivity({
        tenantId: session.tenant.id,
        actor: userActor(session),
        action: "company.created",
        targetType: "company",
        targetLabel: createdCompany,
        targetId: createdCompanyId,
      });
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

    const rateTyped = String(formData.get("hourlyRate") ?? "").trim();
    const rateCents = rateTyped === "" ? null : parsePriceToCents(rateTyped);
    if (rateTyped !== "" && (rateCents === null || rateCents > 100000000)) {
      return { error: "Type the hourly rate like 60.00.", fields: { hourlyRate: "Type the hourly rate like 60.00." } };
    }

    const result = await updateContact(supabase, session.tenant.id, contactId, {
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      notes: parsed.data.notes,
      ...(formData.has("hourlyRate") ? { hourly_rate_cents: rateCents } : {}),
    });

    if (!result.ok) {
      await failAction(result.error, { tenantId: session.tenant.id, module: "contacts" });
      return { error: "The contact could not be updated. Check the fields and try again.", fields: {} };
    }

    const linkedCompany = formData.has("companyName")
      ? await applyCompany(supabase, session.tenant.id, contactId, parsed.data.companyName)
      : null;

    if (writes.data.length) {
      const saved = await saveRecordFields(supabase, session.tenant.id, writes.data, contactId);
      if (!saved.ok) {
        await failAction(saved.error, { tenantId: session.tenant.id, module: "contacts" });
        return { error: "The contact was saved, but a field value was not. Try again.", fields: {} };
      }
    }

    await recordActivity({
      tenantId: session.tenant.id,
      actor: userActor(session),
      action: "contact.updated",
      targetType: "contact",
      targetLabel: parsed.data.name,
      targetId: contactId,
    });
    if (linkedCompany?.created) {
      await recordActivity({
        tenantId: session.tenant.id,
        actor: userActor(session),
        action: "company.created",
        targetType: "company",
        targetLabel: linkedCompany.name,
        targetId: linkedCompany.id,
      });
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

    const existing = deleted
      ? await getContact(supabase, session.tenant.id, contactId)
      : null;
    const result = await setContactDeleted(supabase, session.tenant.id, contactId, deleted);
    if (!result.ok) {
      if (result.error.code !== "CRM_AUDIT_WRITE_FAILED") {
        await failAction(result.error, { tenantId: session.tenant.id, module: "contacts" });
      }
      return {
        error: "The contact could not be changed. Try again. If it keeps happening, contact pr-axis.",
      };
    }

    if (deleted) {
      await recordActivity({
        tenantId: session.tenant.id,
        actor: userActor(session),
        action: "contact.deleted",
        targetType: "contact",
        targetLabel: existing?.ok && existing.data ? existing.data.name : "Unknown contact",
        targetId: contactId,
      });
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

const contactsListQuery = z.object({
  q: z.string().trim().max(500),
  company: z.string().trim().max(200),
  tag: z.string().trim().max(200),
  showDeleted: z.boolean(),
  filter: z.enum(CONTACT_STRIP_FILTERS).nullish().transform((value) => value ?? null),
  page: z.number().int().positive().max(1_000_000),
});

/** One filtered Contacts page, read with the same tenant scope and 50-row cap. */
export async function loadContactsPageAction(
  input: ContactsListQuery,
): Promise<{ ok: true; data: ContactsListData } | { ok: false; error: string }> {
  const parsed = contactsListQuery.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the filters and try again." };

  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    await requireFeatureEnabled(tenantId, "core_crm", "contacts");

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const page = parsed.data.page;
    const filter = parsed.data.filter;
    const timeZone = session.data.tenant.timezone ?? "Asia/Manila";
    const today = dateInZone(new Date(), timeZone);
    let owedContactIds: readonly string[] | undefined;
    if (filter === "owed") {
      const summary = await getContactsStripSummary(supabase, tenantId, { today, timeZone });
      if (!summary.ok) throw summary.error;
      owedContactIds = summary.data.owedContactIds;
    }
    const visibility = {
      lifecycle: "won" as const,
      includeDeleted: parsed.data.showDeleted && !filter,
      includeArchived: false,
    };
    const filters = {
      ...visibility,
      search: parsed.data.q || undefined,
      companyId: parsed.data.company || undefined,
      tag: parsed.data.tag || undefined,
      filter,
      today,
      timeZone,
      owedContactIds,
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
        "Contacts could not load. Try again.",
      ),
    };
  }
}

/** The contact's read-only page link, made once and then reused. */
export async function createClientPageLinkAction(
  contactId: string,
): Promise<{ link?: string; error?: string }> {
  try {
    const { session, supabase } = await context();
    if (!can(session.role, "contacts.write")) throw new AppError("CRM_UNAUTHORIZED");
    const token = randomBytes(24).toString("hex");
    const saved = await saveClientPageToken(supabase, session.tenant.id, contactId, token);
    if (!saved.ok) throw saved.error;
    if (!saved.data) return { error: CLIENT_PAGE.linkFailed };
    revalidatePath(`/contacts/${contactId}`);
    return { link: clientPageLink(saved.data) };
  } catch (cause) {
    return { error: await contactCatch(cause, CLIENT_PAGE.linkFailed) };
  }
}

/** Turning the page off removes the token, so the old link matches nothing. */
export async function turnOffClientPageLinkAction(
  contactId: string,
): Promise<{ error?: string }> {
  try {
    const { session, supabase } = await context();
    if (!can(session.role, "contacts.write")) throw new AppError("CRM_UNAUTHORIZED");
    const cleared = await clearClientPageToken(supabase, session.tenant.id, contactId);
    if (!cleared.ok) throw cleared.error;
    revalidatePath(`/contacts/${contactId}`);
    return {};
  } catch (cause) {
    return { error: await contactCatch(cause, CLIENT_PAGE.offFailed) };
  }
}
