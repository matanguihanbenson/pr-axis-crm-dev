"use server";

import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { recordAudit, type AuditInput } from "@/lib/db/audit";
import {
  getPublishedGuide,
  recordGuideView,
  voteGuideHelpful,
  type GuideViewSource,
} from "@/lib/db/guides";
import {
  addTicketMessage,
  addTicketSystemEntry,
  createTenantTicket,
  getTenantTicket,
  setTenantTicketStatus,
  type TicketAttachment,
} from "@/lib/db/tickets";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import {
  TICKET_AUDIT_FAILURE_MESSAGE,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  type TicketCategory,
  type TicketPriority,
} from "@/lib/tickets";
import { firstIssue, guideViewSchema, guideVoteSchema } from "@/lib/utils/validation";

const MAX_FILES = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/csv",
  "text/plain",
];

type AttachmentResult =
  | { error: AppError; attachments: [] }
  | { error: null; attachments: TicketAttachment[] };

/** Size and type are checked before anything is written, so a bad file fails early. */
async function uploadAttachments(
  tenantId: string,
  ticketId: string,
  files: File[],
): Promise<AttachmentResult> {
  const chosen = files.filter((file) => file.size > 0);
  if (chosen.length === 0) return { error: null, attachments: [] };

  if (chosen.length > MAX_FILES) {
    return { error: new AppError("CRM_TICKET_TOO_MANY_ATTACHMENTS"), attachments: [] };
  }
  if (chosen.some((file) => file.size > MAX_BYTES)) {
    return { error: new AppError("CRM_TICKET_ATTACHMENT_TOO_LARGE"), attachments: [] };
  }
  if (chosen.some((file) => !ALLOWED_TYPES.includes(file.type))) {
    return { error: new AppError("CRM_TICKET_INVALID_FILE_TYPE"), attachments: [] };
  }

  const admin = getAdminSupabase();
  if (!admin) return { error: new AppError("CRM_CONFIG_MISSING"), attachments: [] };

  const attachments: TicketAttachment[] = [];
  for (const file of chosen) {
    const safeName = file.name.replace(/[^\w.-]+/g, "-");
    const path = `${tenantId}/${ticketId}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await admin.storage
      .from("ticket-attachments")
      .upload(path, file, { contentType: file.type, upsert: false });

    if (error) {
      return {
        error: new AppError("CRM_TICKET_ATTACHMENT_UPLOAD_FAILED", {
          detail: { bucket: "ticket-attachments", path, thrown: error.message },
        }),
        attachments: [],
      };
    }

    attachments.push({ path, name: file.name, size: file.size, type: file.type });
  }

  return { error: null, attachments };
}

function categoryFrom(value: string): TicketCategory | null {
  return TICKET_CATEGORIES.includes(value as TicketCategory) ? (value as TicketCategory) : null;
}

function priorityFrom(value: string): TicketPriority | null {
  return TICKET_PRIORITIES.includes(value as TicketPriority) ? (value as TicketPriority) : null;
}

/**
 * The ticket is already written when its audit row is attempted. A missing row
 * therefore fails the action with the ticket-exists message and an admin health
 * event, not with the internal code the admin screen uses.
 */
async function recordSupportAudit(input: AuditInput): Promise<string | null> {
  const result = await recordAudit({ ...input, module: "support" });
  if (result.ok) return null;

  return result.error.code === "CRM_AUDIT_WRITE_FAILED"
    ? TICKET_AUDIT_FAILURE_MESSAGE
    : userMessage(result.error.code);
}

export async function createTicketAction(
  formData: FormData,
): Promise<{ error: string | null; ticketId: string | null; ticketNumber: number | null }> {
  const session = await getClientSession();
  if (!session.ok) {
    return {
      error: await failAction(session.error, { module: "support" }, "The ticket could not be created. Contact pr-axis and we will help."),
      ticketId: null,
      ticketNumber: null,
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error: await failAction(
        new AppError("CRM_CONFIG_MISSING"),
        { module: "support" },
        "The ticket could not be created. Contact pr-axis and we will help.",
      ),
      ticketId: null,
      ticketNumber: null,
    };
  }

  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const category = categoryFrom(String(formData.get("category") ?? ""));
  const priority = priorityFrom(String(formData.get("priority") ?? ""));

  if (!title) {
    return { error: userMessage("CRM_TICKET_TITLE_REQUIRED"), ticketId: null, ticketNumber: null };
  }
  if (!description) {
    return { error: userMessage("CRM_TICKET_DESCRIPTION_REQUIRED"), ticketId: null, ticketNumber: null };
  }
  if (!category) {
    return { error: "Choose a category for this ticket.", ticketId: null, ticketNumber: null };
  }
  if (!priority) {
    return { error: "Choose a priority for this ticket.", ticketId: null, ticketNumber: null };
  }

  const tenantId = session.data.tenant.id;
  const created = await createTenantTicket(supabase, {
    tenantId,
    createdBy: session.data.userId,
    title,
    description,
    category,
    priority,
  });

  if (!created.ok) {
    return {
      error: await failAction(created.error, { tenantId, module: "support" }),
      ticketId: null,
      ticketNumber: null,
    };
  }

  const files = formData.getAll("files").filter((entry): entry is File => entry instanceof File);
  const uploaded = await uploadAttachments(tenantId, created.data.id, files);
  if (uploaded.error) {
    return {
      error: await failAction(uploaded.error, { tenantId, module: "support" }),
      ticketId: created.data.id,
      ticketNumber: created.data.ticket_number,
    };
  }

  // The opening post carries the description and the first attachments, so the
  // thread starts with the report the client wrote.
  await addTicketMessage(supabase, {
    ticketId: created.data.id,
    authorId: session.data.userId,
    authorRole: "client",
    body: description,
    attachments: uploaded.attachments,
  });

  const auditError = await recordSupportAudit({
    tenantId,
    actorId: session.data.userId,
    actorRole: session.data.role,
    action: "ticket.created",
    targetType: "support_ticket",
    targetId: created.data.id,
    detail: { number: created.data.ticket_number, category, priority },
  });
  if (auditError) {
    return {
      error: auditError,
      ticketId: created.data.id,
      ticketNumber: created.data.ticket_number,
    };
  }

  revalidatePath("/support");
  return { error: null, ticketId: created.data.id, ticketNumber: created.data.ticket_number };
}

export async function replyAction(formData: FormData): Promise<{ error: string | null }> {
  const session = await getClientSession();
  if (!session.ok) {
    return {
      error: await failAction(session.error, { module: "support" }, "The reply could not be sent. Contact pr-axis and we will help."),
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error: await failAction(
        new AppError("CRM_CONFIG_MISSING"),
        { module: "support" },
        "The reply could not be sent. Contact pr-axis and we will help.",
      ),
    };
  }

  const ticketId = String(formData.get("ticketId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!ticketId) return { error: userMessage("CRM_TICKET_NOT_FOUND") };
  if (!body) return { error: "Write a reply before sending." };

  const tenantId = session.data.tenant.id;
  const existing = await getTenantTicket(supabase, tenantId, ticketId);
  if (!existing.ok) return { error: await failAction(existing.error, { tenantId, module: "support" }) };
  if (!existing.data) return { error: userMessage("CRM_TICKET_NOT_FOUND") };

  const files = formData.getAll("files").filter((entry): entry is File => entry instanceof File);
  const uploaded = await uploadAttachments(tenantId, ticketId, files);
  if (uploaded.error) return { error: await failAction(uploaded.error, { tenantId, module: "support" }) };

  const added = await addTicketMessage(supabase, {
    ticketId,
    authorId: session.data.userId,
    authorRole: "client",
    body,
    attachments: uploaded.attachments,
  });
  if (!added.ok) return { error: await failAction(added.error, { tenantId, module: "support" }) };

  // A reply to a Resolved or Closed ticket reopens it (spec §5).
  const status = existing.data.ticket.status;
  if (status === "Resolved" || status === "Closed") {
    await setTenantTicketStatus(supabase, tenantId, ticketId, "Open");
    await addSystemEntry(ticketId, "Status changed to Open by the client.");
  }

  const auditError = await recordSupportAudit({
    tenantId,
    actorId: session.data.userId,
    actorRole: session.data.role,
    action: "ticket.client_replied",
    targetType: "support_ticket",
    targetId: ticketId,
    detail: { number: existing.data.ticket.ticket_number, reopened: status === "Resolved" || status === "Closed" },
  });
  if (auditError) return { error: auditError };

  revalidatePath(`/support/${ticketId}`);
  revalidatePath("/support");
  return { error: null };
}

async function addSystemEntry(ticketId: string, body: string) {
  const admin = getAdminSupabase();
  if (!admin) return;
  await addTicketSystemEntry(admin, ticketId, body);
}

export async function setTicketStatusAction(
  ticketId: string,
  next: "Open" | "Resolved" | "Closed",
): Promise<{ error: string | null }> {
  const session = await getClientSession();
  if (!session.ok) {
    return {
      error: await failAction(
        session.error,
        { module: "support" },
        "The ticket status could not be changed. Contact pr-axis and we will help.",
      ),
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error: await failAction(
        new AppError("CRM_CONFIG_MISSING"),
        { module: "support" },
        "The ticket status could not be changed. Contact pr-axis and we will help.",
      ),
    };
  }

  const tenantId = session.data.tenant.id;
  const existing = await getTenantTicket(supabase, tenantId, ticketId);
  if (!existing.ok) return { error: await failAction(existing.error, { tenantId, module: "support" }) };
  if (!existing.data) return { error: userMessage("CRM_TICKET_NOT_FOUND") };

  const current = existing.data.ticket.status;
  const allowed =
    (next === "Closed" && current !== "Closed") ||
    (next === "Open" && (current === "Resolved" || current === "Closed")) ||
    (next === "Resolved" && current === "Open");

  if (!allowed) {
    return {
      error: userMessage(
        current === "Closed" ? "CRM_TICKET_ALREADY_CLOSED" : "CRM_TICKET_NOT_FOUND",
      ),
    };
  }

  const updated = await setTenantTicketStatus(supabase, tenantId, ticketId, next);
  if (!updated.ok) return { error: await failAction(updated.error, { tenantId, module: "support" }) };

  await addSystemEntry(ticketId, `Status changed to ${next} by the client.`);

  const auditError = await recordSupportAudit({
    tenantId,
    actorId: session.data.userId,
    actorRole: session.data.role,
    action: "ticket.client_status_changed",
    targetType: "support_ticket",
    targetId: ticketId,
    detail: { number: existing.data.ticket.ticket_number, from: current, to: next },
  });
  if (auditError) return { error: auditError };

  revalidatePath(`/support/${ticketId}`);
  revalidatePath("/support");
  return { error: null };
}

export async function voteGuideAction(
  slug: string,
  helpful: boolean,
): Promise<{ error: string | null }> {
  const parsed = guideVoteSchema.safeParse({ slug, helpful });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const session = await getClientSession();
  if (!session.ok) {
    return {
      error: await failAction(session.error, { module: "support" }, "The vote could not be saved. Try again."),
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error: await failAction(
        new AppError("CRM_CONFIG_MISSING"),
        { module: "support" },
        "The vote could not be saved. Try again.",
      ),
    };
  }

  // A vote only exists for a guide the client can read, so the guide is
  // checked before the vote is written.
  const guide = await getPublishedGuide(supabase, parsed.data.slug);
  if (!guide.ok) return { error: await failAction(guide.error, { tenantId: session.data.tenant.id, module: "support" }) };
  if (!guide.data) return { error: userMessage("CRM_GUIDE_NOT_FOUND") };

  const saved = await voteGuideHelpful(supabase, {
    slug: parsed.data.slug,
    tenantId: session.data.tenant.id,
    userId: session.data.userId,
    helpful: parsed.data.helpful,
  });
  if (!saved.ok) return { error: await failAction(saved.error, { tenantId: session.data.tenant.id, module: "support" }) };

  return { error: null };
}

/**
 * Analytics only: the guide renders whether or not this lands, so the failure
 * is logged here and returned without a toast.
 */
export async function recordGuideViewAction(input: {
  slug: string;
  source: GuideViewSource;
  sessionId: string | null;
}): Promise<{ error: string | null }> {
  const parsed = guideViewSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const session = await getClientSession();
  if (!session.ok) {
    return {
      error: await failAction(
        session.error,
        { module: "support" },
        "The guide view could not be recorded. Try again.",
      ),
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error: await failAction(
        new AppError("CRM_CONFIG_MISSING"),
        { module: "support" },
        "The guide view could not be recorded. Try again.",
      ),
    };
  }

  const guide = await getPublishedGuide(supabase, parsed.data.slug);
  if (!guide.ok) return { error: await failAction(guide.error, { tenantId: session.data.tenant.id, module: "support" }) };
  if (!guide.data) return { error: userMessage("CRM_GUIDE_NOT_FOUND") };

  const saved = await recordGuideView(supabase, {
    slug: parsed.data.slug,
    tenantId: session.data.tenant.id,
    userId: session.data.userId,
    source: parsed.data.source,
    sessionId: parsed.data.sessionId,
  });
  if (!saved.ok) return { error: await failAction(saved.error, { tenantId: session.data.tenant.id, module: "support" }) };

  return { error: null };
}
