"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { fireAutomationTrigger } from "@/lib/automations-hooks";
import { recordActivity, userActor } from "@/lib/db/activity";
import { createCompany, setContactCompany } from "@/lib/db/companies";
import { createLead, updateContact } from "@/lib/db/contacts";
import { closeLead, pickUpLaterLeads, reopenLead, saveLeadNote, updateLead, winLead } from "@/lib/db/leads";
import { getLeadsPage, type LeadsPage } from "@/lib/db/leads-content";
import { withLastTouch } from "@/lib/db/lead-touches";
import { LEAD_LOST_REASONS, LEAD_NOT_ADDED, leadFieldErrors, leadRefused, type LeadAddResult } from "@/lib/leads";
import { AppError, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

const leadEdit = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(4).max(40),
  email: z.string().trim().max(200),
  company: z.string().trim().max(120),
  notes: z.string().trim().max(2000),
});

const newLead = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(4).max(40),
  email: z.string().trim().max(200),
  company: z.string().trim().max(120),
  source: z.string().trim().min(1).max(60),
  notes: z.string().trim().max(2000),
});

/**
 * The Add lead panel's one write. It uses the lead writer, never a second
 * insert. Every answer names its status, so the panel can only close on a
 * lead that really exists.
 */
export async function createLeadAction(input: z.infer<typeof newLead>): Promise<LeadAddResult> {
  const session = await getClientSession();
  if (!session.ok) return leadRefused("Your session ended. Sign in and try again.");
  if (!can(session.data.role, "contacts.write")) {
    return leadRefused("You do not have permission to add a lead.");
  }

  const parsed = newLead.safeParse(input);
  const email = parsed.success ? parsed.data.email : "";
  if (!parsed.success) {
    return leadRefused("Add a name and a phone number of at least 7 digits.");
  }
  if (email && !z.email().safeParse(email).success) {
    return leadRefused("Add a full email address, like name@example.com.");
  }
  const fields = leadFieldErrors(parsed.data);
  if (Object.keys(fields).length > 0) {
    return leadRefused(Object.values(fields)[0] ?? LEAD_NOT_ADDED);
  }

  const supabase = await getServerSupabase();
  if (!supabase) return leadRefused("The app is not configured. Contact pr-axis.");

  const tenantId = session.data.tenant.id;
  try {
    const result = await createLead(supabase, tenantId, {
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email || null,
      source: parsed.data.source,
      notes: parsed.data.notes || null,
    });

    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "leads" });
      const reason = result.error.message;
      return leadRefused(
        result.error.code === "CRM_VALIDATION_FAILED" && reason
          ? reason
          : LEAD_NOT_ADDED,
      );
    }

    revalidatePath("/leads");
    revalidatePath("/pipeline");

    if (!result.data.created) {
      const match = result.data.duplicate;
      return {
        status: "duplicate",
        message: `${match.name} is already on your list. Open the record to add a note.`,
        duplicate: { id: match.id, name: match.name, lifecycle: match.lifecycle },
      };
    }

    let companyWarning = "";
    let createdCompany: string | null = null;
    let createdCompanyId: string | null = null;
    if (parsed.data.company) {
      const company = await createCompany(supabase, tenantId, { name: parsed.data.company });
      if (company.ok && !company.data.existing) {
        createdCompany = company.data.company.name;
        createdCompanyId = company.data.company.id;
      }
      const linked = company.ok
        ? await setContactCompany(supabase, tenantId, result.data.contact.id, company.data.company.id)
        : company;
      if (!linked.ok) {
        await failAction(linked.error, { tenantId, module: "leads" });
        companyWarning = " The company was not linked.";
      }
    }

    await recordActivity({
      tenantId,
      actor: userActor(session.data),
      action: "lead.created",
      targetType: "lead",
      targetLabel: result.data.contact.name,
      targetId: result.data.contact.id,
    });
    if (createdCompany) {
      await recordActivity({
        tenantId,
        actor: userActor(session.data),
        action: "company.created",
        targetType: "company",
        targetLabel: createdCompany,
        targetId: createdCompanyId,
      });
    }

    revalidatePath(`/leads/${result.data.contact.id}`);
    return {
      status: "created",
      message: `${result.data.contact.name} is on your Leads page.${companyWarning}`,
    };
  } catch (cause) {
    if (cause instanceof AppError) {
      await failAction(cause, { tenantId, module: "leads" });
      return leadRefused(cause.message || LEAD_NOT_ADDED);
    }
    return leadRefused(LEAD_NOT_ADDED);
  }
}

/**
 * Saves the note on a lead. Both client roles may write a lead, and the
 * capability in use is contacts.write, because a lead is a contacts row until
 * the work is won.
 */
export async function saveLeadNoteAction(
  leadId: string,
  note: string,
): Promise<{ error: string | null }> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  if (!can(session.data.role, "contacts.write")) {
    return { error: "You do not have permission to change this lead." };
  }

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." };

  const result = await saveLeadNote(supabase, session.data.tenant.id, leadId, note);
  if (!result.ok) {
    await failAction(result.error, {
      tenantId: session.data.tenant.id,
      module: "leads",
    });
    return {
      error:
        result.error.code === "CRM_VALIDATION_FAILED"
          ? "The note is too long. Keep it under 2000 characters."
          : "The note was not saved. Try again.",
    };
  }

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  return { error: null };
}

type LeadWonInput = {
  id: string;
  companyId: string | null;
  companyName: string | null;
  phone: string | null;
  email: string | null;
};

function sessionRefusal(role: Parameters<typeof can>[0]): string | null {
  return can(role, "contacts.write") ? null : "You do not have permission to change this lead.";
}

/** Marks one or more chosen leads won. Every write is a win_lead call. */
export async function winLeadsAction(leads: LeadWonInput[]): Promise<{ error: string | null }> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  const refusal = sessionRefusal(session.data.role);
  if (refusal) return { error: refusal };

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." };
  const tenantId = session.data.tenant.id;

  for (const lead of leads) {
    const result = await winLead(supabase, lead.id, {
      id: lead.companyId,
      name: lead.companyId ? null : lead.companyName,
      phone: lead.phone,
      email: lead.email,
    });
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "leads" });
      return { error: "The lead was not won. Nothing changed for it. Try again." };
    }
    await fireAutomationTrigger({
      tenantId,
      triggerType: "deal_won",
      sourceRecordId: lead.id,
      contactId: lead.id,
    });
  }

  for (const lead of leads) revalidatePath(`/leads/${lead.id}`);
  revalidatePath("/leads");
  revalidatePath("/pipeline");
  revalidatePath("/contacts");
  return { error: null };
}

/** Closes one or more chosen leads as lost, with one reason for the selection. */
export async function loseLeadsAction(
  ids: string[],
  reason: string,
  note: string,
): Promise<{ error: string | null }> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  const refusal = sessionRefusal(session.data.role);
  if (refusal) return { error: refusal };
  if (!(LEAD_LOST_REASONS as readonly string[]).includes(reason)) {
    return { error: "Choose one of the six reasons." };
  }
  if (reason === "Other" && !note.trim()) {
    return { error: "Add a note to say why the lead was lost." };
  }

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." };
  const tenantId = session.data.tenant.id;

  for (const id of ids) {
    const result = await closeLead(
      supabase,
      id,
      "lost",
      reason,
      null,
      reason === "Other" ? note.trim() : null,
    );
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "leads" });
      return { error: "The lead was not marked lost. Nothing changed for it. Try again." };
    }
  }

  revalidatePath("/leads");
  revalidatePath("/pipeline");
  return { error: null };
}

/** Sets one or more chosen leads for later, with one revisit date. */
export async function setLeadsLaterAction(
  ids: string[],
  date: string,
): Promise<{ error: string | null }> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  const refusal = sessionRefusal(session.data.role);
  if (refusal) return { error: refusal };
  const parsed = z.iso.date().safeParse(date);
  if (!parsed.success) return { error: "Choose the day you come back to this lead." };

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." };
  const tenantId = session.data.tenant.id;

  for (const id of ids) {
    const result = await closeLead(supabase, id, "later", null, parsed.data, null);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "leads" });
      return { error: "The lead was not set for later. Nothing changed for it. Try again." };
    }
  }

  revalidatePath("/leads");
  revalidatePath("/pipeline");
  return { error: null };
}

/** Puts one or more won, lost or later leads back on the Open tab. */
export async function reopenLeadsAction(ids: string[]): Promise<{ error: string | null }> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  const refusal = sessionRefusal(session.data.role);
  if (refusal) return { error: refusal };

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." };
  const tenantId = session.data.tenant.id;

  for (const id of ids) {
    const result = await reopenLead(supabase, id);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "leads" });
      return { error: "The lead was not reopened. Nothing changed for it. Try again." };
    }
  }

  for (const id of ids) revalidatePath(`/leads/${id}`);
  revalidatePath("/leads");
  revalidatePath("/pipeline");
  return { error: null };
}

/** Saves the Add panel fields on one lead. A save with no change writes nothing. */
/**
 * A first reply went out. The person is marked as answered through the contact
 * writer the app already has, so the waiting tab and the dashboard agree.
 */
export async function markLeadContactedAction(
  leadId: string,
): Promise<{ error: string | null }> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  if (!can(session.data.role, "contacts.write")) {
    return { error: "Your role cannot change a lead." };
  }
  const parsed = z.uuid().safeParse(leadId);
  if (!parsed.success) return { error: "That lead could not be found. Refresh and try again." };

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." };
  const tenantId = session.data.tenant.id;

  const result = await updateContact(supabase, tenantId, parsed.data, { replied: true });
  if (!result.ok) {
    await failAction(result.error, { tenantId, module: "leads" });
    return { error: "The lead was not marked. Nothing changed. Try again." };
  }

  revalidatePath("/leads");
  revalidatePath(`/leads/${parsed.data}`);
  revalidatePath("/dashboard");
  return { error: null };
}

export async function updateLeadAction(
  id: string,
  input: z.infer<typeof leadEdit>,
): Promise<{ error: string | null; fields?: Record<string, string> }> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  const refusal = sessionRefusal(session.data.role);
  if (refusal) return { error: refusal };

  const parsed = leadEdit.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the name, the phone and the email, then try again." };
  }
  const fields = leadFieldErrors(parsed.data);
  if (Object.keys(fields).length > 0) return { error: null, fields };

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." };
  const tenantId = session.data.tenant.id;

  const result = await updateLead(supabase, tenantId, id, parsed.data);
  if (!result.ok) {
    await failAction(result.error, { tenantId, module: "leads" });
    const field = result.error.detail?.field;
    if (field === "phone") return { error: null, fields: { phone: "This phone belongs to another lead." } };
    if (field === "email") return { error: null, fields: { email: "This email belongs to another lead." } };
    return { error: "The lead was not saved. Nothing changed. Try again." };
  }

  await recordActivity({
    tenantId,
    actor: userActor(session.data),
    action: "contact.updated",
    targetType: "contact",
    targetLabel: parsed.data.name,
  });

  revalidatePath("/leads");
  revalidatePath(`/leads/${id}`);
  return { error: null };
}

const leadsTabInput = z.object({
  tab: z.enum(["all", "waiting", "revisit", "not_contacted"]),
  page: z.number().int().positive().max(1_000_000),
  search: z.string().trim().max(80).optional().default(""),
  source: z.string().trim().max(40).optional().default(""),
});

/** One Leads tab page, read with the same tenant scope and 50-row cap. */
export async function loadLeadsTabAction(input: {
  tab: string;
  page: number;
  search?: string;
  source?: string;
}): Promise<{ ok: true; data: LeadsPage } | { ok: false; error: string }> {
  const parsed = leadsTabInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose a lead view." };

  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    const { tenant } = session.data;
    tenantId = tenant.id;
    await requireFeatureEnabled(tenantId, "core_crm", "leads");

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    await pickUpLaterLeads(supabase, tenantId);
    const timeZone = tenant.timezone ?? "Asia/Manila";
    const page = await getLeadsPage(
      supabase,
      tenantId,
      parsed.data.tab,
      timeZone,
      new Date(),
      parsed.data.page,
      { search: parsed.data.search, source: parsed.data.source },
    );
    if (!page.ok) throw page.error;
    const data = await withLastTouch(supabase, tenantId, page.data, timeZone);
    return { ok: true, data };
  } catch (cause) {
    const error = toAppError(cause, "CRM_DATA_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "leads" },
        "Leads could not load. Try again.",
      ),
    };
  }
}
