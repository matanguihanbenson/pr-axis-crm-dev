import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AUTOMATION_DEFAULT_VISIT_HOURS,
  AUTOMATION_SKIP_COPY,
  automationStepSchema,
  type AutomationStep,
  type AutomationTrigger,
} from "@/lib/automations";
import {
  claimAutomationRun,
  createAutomationRun,
  finishAutomationRun,
  holdAutomationRun,
  listActiveAutomationsForTrigger,
  listAutomations,
  listDueAutomationRuns,
  listPendingAutomationRunsForRecord,
  reschedulePendingAutomationRun,
  skipPendingAutomationRun,
  type AutomationRun,
} from "@/lib/db/automations";
import { isQuietHours, scheduleAutomationRun } from "@/lib/automation-run-log";
import { AUTOMATIC_ACTOR, recordActivity } from "@/lib/db/activity";
import { getEmailTemplate } from "@/lib/db/email-templates";
import { appendLeadNote } from "@/lib/db/leads";
import { planFeatureRefusal, planLimitRefusal } from "@/lib/db/limits";
import { createOutboundMessage, markMessageResult } from "@/lib/db/messages";
import { getTenantById } from "@/lib/db/tenants";
import type { Tenant } from "@/lib/db/types";
import { emailBusinessFacts } from "@/lib/mail/email-template-facts";
import { renderEmailTemplate } from "@/lib/mail/email-template-render";
import { resolveMailProvider } from "@/lib/mail/providers";
import { sendMail } from "@/lib/mail/send";
import type { MailProvider } from "@/lib/mail/providers/types";
import { platformFromAddress } from "@/lib/mail/test-message";
import { workflowIdForAutomationTrigger, workflowRunAllowed } from "@/lib/workflows";

export type AutomationTriggerEvent = {
  tenantId: string;
  triggerType: AutomationTrigger;
  /** The record that fired the event: contact id, appointment id or lead id. */
  sourceRecordId: string;
  /** The contact the steps act on (recipient and notes record). */
  contactId: string;
  /** The stage a deal moved to, for the deal_stage_changed trigger. */
  stageId?: string;
};

export type AutomationRunOptions = {
  provider?: MailProvider;
  from?: string;
  now?: Date;
};

export type AutomationRunSummary = {
  created: number;
  ok: number;
  skipped: number;
  failed: number;
};

type ContactRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
};

type VisitRow = {
  id: string;
  contact_id: string | null;
  starts_at: string | null;
  status: string;
  is_test: boolean;
  deleted_at: string | null;
};

type StepOutcome = {
  status: "ok" | "skipped" | "failed";
  error: string | null;
};

function skipped(error: string): StepOutcome {
  return { status: "skipped", error };
}

function failed(error: string): StepOutcome {
  return { status: "failed", error };
}

async function eligibleTenant(
  admin: SupabaseClient,
  tenantId: string,
  workflowId?: string | null,
): Promise<{ ok: true; tenant: Tenant } | { ok: false; reason: string }> {
  const tenant = await getTenantById(admin, tenantId);
  if (!tenant.ok) return { ok: false, reason: "The business could not be read." };
  if (!tenant.data || tenant.data.deleted_at) {
    return { ok: false, reason: "The business is not available." };
  }
  if (tenant.data.status !== "active") {
    return { ok: false, reason: "The business is not active." };
  }
  if (!workflowRunAllowed(tenant.data, workflowId)) {
    return {
      ok: false,
      reason: tenant.data.workflows_paused
        ? "Automations are paused for this business."
        : "This workflow is off for this business.",
    };
  }
  const featureRefusal = await planFeatureRefusal(admin, tenantId, "automations");
  if (featureRefusal) return { ok: false, reason: featureRefusal };
  return { ok: true, tenant: tenant.data };
}

async function readContact(
  admin: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<ContactRow | null> {
  const { data, error } = await admin
    .from("contacts")
    .select("id, name, email, phone")
    .eq("tenant_id", tenantId)
    .eq("id", contactId)
    .is("deleted_at", null)
    .maybeSingle<ContactRow>();
  if (error || !data) return null;
  return data;
}

async function readVisit(
  admin: SupabaseClient,
  tenantId: string,
  appointmentId: string,
): Promise<VisitRow | null> {
  const { data, error } = await admin
    .from("appointments")
    .select("id, contact_id, starts_at, status, is_test, deleted_at")
    .eq("tenant_id", tenantId)
    .eq("id", appointmentId)
    .maybeSingle<VisitRow>();
  if (error || !data) return null;
  return data;
}

function visitReminderHours(hours: number | undefined): number {
  return Number.isFinite(hours) && (hours ?? 0) >= 1
    ? Math.trunc(hours as number)
    : AUTOMATION_DEFAULT_VISIT_HOURS;
}

function visitStateSkipReason(visit: VisitRow | null, now: Date): string | null {
  if (!visit || visit.deleted_at) return AUTOMATION_SKIP_COPY.visitGone;
  if (visit.is_test) return AUTOMATION_SKIP_COPY.visitTest;
  if (visit.status === "cancelled") return AUTOMATION_SKIP_COPY.visitCancelled;
  if (visit.status !== "booked" && visit.status !== "confirmed") {
    return AUTOMATION_SKIP_COPY.visitNotBooked;
  }
  if (!visit.starts_at || !Number.isFinite(Date.parse(visit.starts_at))) {
    return AUTOMATION_SKIP_COPY.visitNoStart;
  }
  if (Date.parse(visit.starts_at) <= now.getTime()) return AUTOMATION_SKIP_COPY.visitPast;
  return null;
}

function visitScheduleSkipReason(
  visit: VisitRow | null,
  now: Date,
  hours: number,
): string | null {
  const state = visitStateSkipReason(visit, now);
  if (state) return state;
  const startsMs = Date.parse(visit?.starts_at ?? "");
  const reminderAt = startsMs - hours * 60 * 60_000;
  if (reminderAt <= now.getTime()) return AUTOMATION_SKIP_COPY.visitSoon;
  return null;
}

async function visitRunSkipReason(
  admin: SupabaseClient,
  run: AutomationRun,
  now: Date,
): Promise<string | null> {
  const visit = await readVisit(admin, run.tenantId, run.sourceRecordId);
  return visitStateSkipReason(visit, now);
}

async function holdRefusedAutomationMail(
  admin: SupabaseClient,
  run: AutomationRun,
  input: { to: string; from: string; subject: string; body: string; now: Date },
): Promise<void> {
  await admin.from("mail_messages").insert({
    tenant_id: run.tenantId,
    tenant_code: run.tenantId,
    address: input.to,
    sender: input.from,
    subject: input.subject,
    body_text: input.body,
    thread_key: `automation:${run.automationId}:${run.sourceRecordId}`,
    provider_message_id: `automation-held:${run.id}`,
    mail_check: {},
    state: "held",
    held_reason: "provider_refused",
    received_at: input.now.toISOString(),
  });
}

async function runSendEmail(
  admin: SupabaseClient,
  tenant: Tenant,
  run: AutomationRun,
  step: Extract<AutomationStep, { action: "send_email" }>,
  contact: ContactRow,
  options: AutomationRunOptions,
  automationName: () => Promise<string>,
): Promise<StepOutcome> {
  const to = contact.email?.trim() ?? "";
  if (!to) return skipped("The contact has no email address.");

  const from = (options.from ?? platformFromAddress())?.trim() ?? "";
  let provider = options.provider;
  if (!from) {
    return run.triggerType === "visit_coming_up"
      ? skipped(AUTOMATION_SKIP_COPY.mailNotSetUp)
      : failed("The sender address is not configured.");
  }
  if (run.triggerType === "visit_coming_up" && !provider) {
    const resolved = await resolveMailProvider();
    if (!resolved.ok) return skipped(AUTOMATION_SKIP_COPY.mailNotSetUp);
    provider = resolved.provider;
  }

  const template = await getEmailTemplate(admin, run.tenantId, step.templateId);
  if (!template.ok) return failed("The template email could not be read.");
  if (!template.data) return skipped("The template email was removed.");

  const limitRefusal = await planLimitRefusal(admin, run.tenantId, "emails_month", { add: 1 });
  if (limitRefusal) return skipped(limitRefusal);

  let rendered: { subject: string; text: string; html: string };
  try {
    rendered = await renderEmailTemplate(template.data, emailBusinessFacts(tenant), {
      name: contact.name,
      email: to,
    });
  } catch {
    return failed("The template email could not be rendered.");
  }

  const created = await createOutboundMessage(admin, run.tenantId, {
    contactId: run.contactId,
    channel: "email",
    body: rendered.text,
    subject: rendered.subject,
  });
  if (!created.ok) return failed("The email record could not be saved.");

  const sent = await sendMail(
    admin,
    {
      tenantId: run.tenantId,
      reason: "automation",
      workflowId: workflowIdForAutomationTrigger(run.triggerType),
      messageKey: `automation:${run.automationId}:${run.sourceRecordId}:${run.stepIndex}`,
      draft: {
        from: { address: from, name: tenant.business_name },
        to: [to],
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
      },
    },
    provider ? { provider } : {},
  );

  if (!sent.ok) {
    await markMessageResult(admin, created.data.id, {
      status: "failed",
      providerError: sent.message,
    });
    if (sent.reason === "provider") {
      try {
        await holdRefusedAutomationMail(admin, run, {
          to,
          from,
          subject: rendered.subject,
          body: rendered.text,
          now: options.now ?? new Date(),
        });
      } catch {
        // The failed message row already keeps the whole mail.
      }
    }
    return sent.reason === "cap" || sent.reason === "paused"
      ? skipped(sent.message)
      : failed(sent.message);
  }

  await markMessageResult(admin, created.data.id, {
    status: "sent",
    providerMessageId: sent.providerMessageId,
  });
  await recordActivity({
    tenantId: run.tenantId,
    actor: AUTOMATIC_ACTOR,
    action: "email.sent",
    targetType: "contact",
    targetLabel: contact.name,
    targetId: run.contactId,
    source: await automationName(),
  });
  return { status: "ok", error: null };
}

async function runAddNote(
  admin: SupabaseClient,
  run: AutomationRun,
  step: Extract<AutomationStep, { action: "add_note" }>,
  contact: ContactRow,
  automationName: () => Promise<string>,
): Promise<StepOutcome> {
  const saved = await appendLeadNote(admin, run.tenantId, run.contactId, step.text);
  if (!saved.ok) {
    return saved.error.code === "CRM_VALIDATION_FAILED"
      ? skipped("The note is too long to add to this contact.")
      : failed("The note could not be added.");
  }
  await recordActivity({
    tenantId: run.tenantId,
    actor: AUTOMATIC_ACTOR,
    action: "contact.updated",
    targetType: "contact",
    targetLabel: contact.name,
    targetId: run.contactId,
    source: await automationName(),
  });
  return { status: "ok", error: null };
}

async function executeStep(
  admin: SupabaseClient,
  tenant: Tenant,
  run: AutomationRun,
  options: AutomationRunOptions,
  automationName: () => Promise<string>,
): Promise<StepOutcome> {
  const parsed = automationStepSchema.safeParse(run.action);
  if (!parsed.success) return skipped("The step is no longer valid.");

  const contact = await readContact(admin, run.tenantId, run.contactId);
  if (!contact) return skipped("The contact is no longer available.");

  if (parsed.data.action === "add_note") {
    return runAddNote(admin, run, parsed.data, contact, automationName);
  }
  return runSendEmail(admin, tenant, run, parsed.data, contact, options, automationName);
}

async function processRun(
  admin: SupabaseClient,
  run: AutomationRun,
  tenant: Tenant,
  options: AutomationRunOptions,
  automationName: () => Promise<string>,
): Promise<"ok" | "skipped" | "failed" | "busy"> {
  const claimed = await claimAutomationRun(admin, run.tenantId, run.id);
  if (!claimed.ok) return "failed";
  if (!claimed.data) return "busy";

  const claimedRun = claimed.data;
  let outcome: StepOutcome;
  try {
    const visitSkip =
      claimedRun.triggerType === "visit_coming_up"
        ? await visitRunSkipReason(admin, claimedRun, options.now ?? new Date())
        : null;
    outcome = visitSkip
      ? skipped(visitSkip)
      : await executeStep(admin, tenant, claimedRun, options, automationName);
  } catch {
    outcome = failed("The automation step did not run.");
  }
  const finishedAt = (options.now ?? new Date()).toISOString();
  await finishAutomationRun(
    admin,
    claimedRun.tenantId,
    claimedRun.id,
    outcome.status,
    outcome.error,
    finishedAt,
  );
  return outcome.status;
}

function countOutcome(summary: AutomationRunSummary, outcome: "ok" | "skipped" | "failed" | "busy") {
  if (outcome === "ok") summary.ok += 1;
  else if (outcome === "skipped") summary.skipped += 1;
  else if (outcome === "failed") summary.failed += 1;
}

async function scheduleVisitReminders(
  admin: SupabaseClient,
  event: AutomationTriggerEvent,
  tenant: Tenant,
  options: AutomationRunOptions,
  summary: AutomationRunSummary,
): Promise<void> {
  const now = options.now ?? new Date();
  const visit = await readVisit(admin, event.tenantId, event.sourceRecordId);
  if (!visit) return;

  const automations = await listActiveAutomationsForTrigger(
    admin,
    event.tenantId,
    "visit_coming_up",
  );
  if (!automations.ok) return;

  const timeZone = tenant.timezone ?? "UTC";
  for (const automation of automations.data) {
    const hours = visitReminderHours(automation.visitHoursBefore);
    const reason = visitScheduleSkipReason(visit, now, hours);
    let schedule: ReturnType<typeof scheduleAutomationRun> | null = null;
    if (!reason && visit.starts_at) {
      const reminderAt = new Date(
        Date.parse(visit.starts_at) - hours * 60 * 60_000,
      );
      schedule = scheduleAutomationRun(reminderAt, timeZone);
    }
    for (let stepIndex = 0; stepIndex < automation.steps.length; stepIndex += 1) {
      const step = automation.steps[stepIndex];
      if (!step || !visit.contact_id) continue;
      const created = await createAutomationRun(admin, {
        tenantId: event.tenantId,
        automationId: automation.id,
        triggerType: "visit_coming_up",
        sourceRecordId: visit.id,
        contactId: visit.contact_id,
        stepIndex,
        action: step,
        dueAt: schedule ? schedule.dueAt.toISOString() : now.toISOString(),
        originalDueAt: schedule ? schedule.originalDueAt.toISOString() : now.toISOString(),
        heldUntil: schedule?.heldUntil ? schedule.heldUntil.toISOString() : null,
      });
      if (!created.ok || !created.data) continue;
      summary.created += 1;
      if (reason) {
        const finished = await finishAutomationRun(
          admin,
          event.tenantId,
          created.data.id,
          "skipped",
          reason,
          now.toISOString(),
        );
        if (finished.ok) summary.skipped += 1;
      }
    }
  }
}

/**
 * Fires every active automation for one trigger event. Immediate steps run now.
 * Delayed steps stay pending until the cron route processes them when due.
 * A failure never escapes to the caller: the source action already succeeded.
 */
export async function runAutomationsForTrigger(
  admin: SupabaseClient,
  event: AutomationTriggerEvent,
  options: AutomationRunOptions = {},
): Promise<AutomationRunSummary> {
  const summary: AutomationRunSummary = { created: 0, ok: 0, skipped: 0, failed: 0 };
  try {
    const eligible = await eligibleTenant(
      admin,
      event.tenantId,
      workflowIdForAutomationTrigger(event.triggerType),
    );
    if (!eligible.ok) return summary;

    if (event.triggerType === "visit_coming_up") {
      await scheduleVisitReminders(admin, event, eligible.tenant, options, summary);
      return summary;
    }

    const automations = await listActiveAutomationsForTrigger(
      admin,
      event.tenantId,
      event.triggerType,
      event.stageId ?? null,
    );
    if (!automations.ok) return summary;

    const now = options.now ?? new Date();
    const timeZone = eligible.tenant.timezone ?? "UTC";
    for (const automation of automations.data) {
      const scheduledDue = new Date(
        now.getTime() + Math.max(0, automation.delayMinutes) * 60_000,
      );
      const schedule = scheduleAutomationRun(scheduledDue, timeZone);
      for (let stepIndex = 0; stepIndex < automation.steps.length; stepIndex += 1) {
        const step = automation.steps[stepIndex];
        if (!step) continue;
        const created = await createAutomationRun(admin, {
          tenantId: event.tenantId,
          automationId: automation.id,
          triggerType: event.triggerType,
          sourceRecordId: event.sourceRecordId,
          contactId: event.contactId,
          stepIndex,
          action: step,
          dueAt: schedule.dueAt.toISOString(),
          originalDueAt: schedule.originalDueAt.toISOString(),
          heldUntil: schedule.heldUntil ? schedule.heldUntil.toISOString() : null,
        });
        if (!created.ok || !created.data) continue;
        summary.created += 1;
        if (automation.delayMinutes === 0 && !schedule.heldUntil) {
          const outcome = await processRun(
            admin,
            created.data,
            eligible.tenant,
            { ...options, now },
            async () => automation.name,
          );
          countOutcome(summary, outcome);
        }
      }
    }
  } catch {
    // The triggering action must not fail because an automation did.
  }
  return summary;
}

/**
 * Updates pending visit reminders after the appointment moves. A reminder that
 * already ran is left alone, a visit moved to another customer points its
 * pending reminder at the new customer, and a visit that is now cancelled,
 * past or sooner than the chosen notice has its pending reminder marked skipped.
 */
export async function rescheduleVisitRemindersForAppointment(
  admin: SupabaseClient,
  input: { tenantId: string; appointmentId: string; now?: Date },
): Promise<void> {
  try {
    const now = input.now ?? new Date();
    const pending = await listPendingAutomationRunsForRecord(
      admin,
      input.tenantId,
      "visit_coming_up",
      input.appointmentId,
    );
    if (!pending.ok || pending.data.length === 0) return;

    const automations = await listAutomations(admin, input.tenantId);
    if (!automations.ok) return;
    const byId = new Map(automations.data.map((automation) => [automation.id, automation]));
    const tenant = await getTenantById(admin, input.tenantId);
    const timeZone =
      tenant.ok && tenant.data?.timezone ? tenant.data.timezone : "UTC";
    const visit = await readVisit(admin, input.tenantId, input.appointmentId);

    for (const run of pending.data) {
      const automation = byId.get(run.automationId);
      const hours = visitReminderHours(automation?.visitHoursBefore);
      const reason = visitScheduleSkipReason(visit, now, hours);
      if (reason) {
        await skipPendingAutomationRun(
          admin,
          run.tenantId,
          run.id,
          reason,
          now.toISOString(),
        );
        continue;
      }
      const startsMs = Date.parse(visit?.starts_at ?? "");
      if (!Number.isFinite(startsMs)) continue;
      const schedule = scheduleAutomationRun(
        new Date(startsMs - hours * 60 * 60_000),
        timeZone,
      );
      await reschedulePendingAutomationRun(admin, run.tenantId, run.id, {
        dueAt: schedule.dueAt.toISOString(),
        originalDueAt: schedule.originalDueAt.toISOString(),
        heldUntil: schedule.heldUntil ? schedule.heldUntil.toISOString() : null,
        contactId: visit?.contact_id ?? undefined,
      });
    }
  } catch {
    // A reminder reschedule must never fail the appointment change.
  }
}

/**
 * Processes pending delayed runs that are due. The cron route calls this, and a
 * test can call it with an explicit clock.
 */
export async function processDueAutomationRuns(
  admin: SupabaseClient,
  options: AutomationRunOptions = {},
): Promise<AutomationRunSummary & { ran: boolean }> {
  const summary: AutomationRunSummary = { created: 0, ok: 0, skipped: 0, failed: 0 };
  const now = options.now ?? new Date();
  const due = await listDueAutomationRuns(admin, now.toISOString());
  if (!due.ok) return { ...summary, ran: false };

  // One automation list per business per pass, read only when a row is about to
  // name its rule, so a batch of due steps never costs a query per step.
  const namesByTenant = new Map<string, Map<string, string>>();
  async function automationNameFor(tenantId: string, automationId: string): Promise<string> {
    let names = namesByTenant.get(tenantId);
    if (!names) {
      const listed = await listAutomations(admin, tenantId);
      names = new Map(listed.ok ? listed.data.map((item) => [item.id, item.name]) : []);
      namesByTenant.set(tenantId, names);
    }
    return names.get(automationId) ?? "";
  }

  for (const run of due.data) {
    const eligible = await eligibleTenant(
      admin,
      run.tenantId,
      workflowIdForAutomationTrigger(run.triggerType),
    );
    if (!eligible.ok) {
      const claimed = await claimAutomationRun(admin, run.tenantId, run.id);
      if (claimed.ok && claimed.data) {
        await finishAutomationRun(
          admin,
          run.tenantId,
          run.id,
          "skipped",
          eligible.reason,
          now.toISOString(),
        );
        summary.skipped += 1;
      }
      continue;
    }
    const timeZone = eligible.tenant.timezone ?? "UTC";
    if (isQuietHours(now, timeZone)) {
      const hold = scheduleAutomationRun(now, timeZone);
      if (hold.heldUntil) {
        await holdAutomationRun(
          admin,
          run.tenantId,
          run.id,
          hold.dueAt.toISOString(),
          hold.heldUntil.toISOString(),
        );
        continue;
      }
    }
    const outcome = await processRun(
      admin,
      run,
      eligible.tenant,
      { ...options, now },
      () => automationNameFor(run.tenantId, run.automationId),
    );
    countOutcome(summary, outcome);
  }
  return { ...summary, ran: true };
}
