import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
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
  listDueAutomationRuns,
  type AutomationRun,
} from "@/lib/db/automations";
import { isQuietHours, scheduleAutomationRun } from "@/lib/automation-run-log";
import { getEmailTemplate } from "@/lib/db/email-templates";
import { appendLeadNote } from "@/lib/db/leads";
import { planFeatureRefusal, planLimitRefusal } from "@/lib/db/limits";
import { createOutboundMessage, markMessageResult } from "@/lib/db/messages";
import { getTenantById } from "@/lib/db/tenants";
import type { Tenant } from "@/lib/db/types";
import { emailBusinessFacts } from "@/lib/mail/email-template-facts";
import { renderEmailTemplate } from "@/lib/mail/email-template-render";
import { sendMail } from "@/lib/mail/send";
import type { MailProvider } from "@/lib/mail/providers/types";
import { platformFromAddress } from "@/lib/mail/test-message";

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
): Promise<{ ok: true; tenant: Tenant } | { ok: false; reason: string }> {
  const tenant = await getTenantById(admin, tenantId);
  if (!tenant.ok) return { ok: false, reason: "The business could not be read." };
  if (!tenant.data || tenant.data.deleted_at) {
    return { ok: false, reason: "The business is not available." };
  }
  if (tenant.data.status !== "active") {
    return { ok: false, reason: "The business is not active." };
  }
  if (tenant.data.workflows_paused) {
    return { ok: false, reason: "Automations are paused for this business." };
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
): Promise<StepOutcome> {
  const to = contact.email?.trim() ?? "";
  if (!to) return skipped("The contact has no email address.");

  const template = await getEmailTemplate(admin, run.tenantId, step.templateId);
  if (!template.ok) return failed("The template email could not be read.");
  if (!template.data) return skipped("The template email was removed.");

  const from = (options.from ?? platformFromAddress())?.trim() ?? "";
  if (!from) return failed("The sender address is not configured.");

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
      messageKey: `automation:${run.automationId}:${run.sourceRecordId}:${run.stepIndex}`,
      draft: {
        from: { address: from, name: tenant.business_name },
        to: [to],
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
      },
    },
    options.provider ? { provider: options.provider } : {},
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
  return { status: "ok", error: null };
}

async function runAddNote(
  admin: SupabaseClient,
  run: AutomationRun,
  step: Extract<AutomationStep, { action: "add_note" }>,
): Promise<StepOutcome> {
  const saved = await appendLeadNote(admin, run.tenantId, run.contactId, step.text);
  if (!saved.ok) {
    return saved.error.code === "CRM_VALIDATION_FAILED"
      ? skipped("The note is too long to add to this contact.")
      : failed("The note could not be added.");
  }
  return { status: "ok", error: null };
}

async function executeStep(
  admin: SupabaseClient,
  tenant: Tenant,
  run: AutomationRun,
  options: AutomationRunOptions,
): Promise<StepOutcome> {
  const parsed = automationStepSchema.safeParse(run.action);
  if (!parsed.success) return skipped("The step is no longer valid.");

  const contact = await readContact(admin, run.tenantId, run.contactId);
  if (!contact) return skipped("The contact is no longer available.");

  if (parsed.data.action === "add_note") {
    return runAddNote(admin, run, parsed.data);
  }
  return runSendEmail(admin, tenant, run, parsed.data, contact, options);
}

async function processRun(
  admin: SupabaseClient,
  run: AutomationRun,
  tenant: Tenant,
  options: AutomationRunOptions,
): Promise<"ok" | "skipped" | "failed" | "busy"> {
  const claimed = await claimAutomationRun(admin, run.tenantId, run.id);
  if (!claimed.ok) return "failed";
  if (!claimed.data) return "busy";

  const claimedRun = claimed.data;
  let outcome: StepOutcome;
  try {
    outcome = await executeStep(admin, tenant, claimedRun, options);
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
    const eligible = await eligibleTenant(admin, event.tenantId);
    if (!eligible.ok) return summary;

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
          const outcome = await processRun(admin, created.data, eligible.tenant, {
            ...options,
            now,
          });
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

  for (const run of due.data) {
    const eligible = await eligibleTenant(admin, run.tenantId);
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
    const outcome = await processRun(admin, run, eligible.tenant, { ...options, now });
    countOutcome(summary, outcome);
  }
  return { ...summary, ran: true };
}
