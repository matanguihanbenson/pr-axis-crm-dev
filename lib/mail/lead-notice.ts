import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { recordActivity } from "@/lib/db/activity";
import { listEmailTemplates } from "@/lib/db/email-templates";
import { draftFromTemplate } from "@/lib/email-templates";
import { emailBusinessFacts } from "@/lib/mail/email-template-facts";
import type { Tenant } from "@/lib/db/types";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { renderEmailTemplate } from "@/lib/mail/email-template-render";
import { sendMail, type MailSendReason } from "@/lib/mail/send";
import { platformFromAddress } from "@/lib/mail/test-message";
import { APP_ORIGIN } from "@/lib/onboarding";

/**
 * The one notice a new lead sends to the business, so a message is not found
 * three days later. It goes to the same notification address as the other
 * alerts, nothing goes out when that address is empty, and a failed send never
 * undoes the lead: the visitor still sees the thank-you line and the lead keeps
 * a row saying the notice did not go.
 */

/** The shared sender names no lead reason, so the outbox row carries this one. */
const LEAD_NOTICE_REASON = "lead_notice" as MailSendReason;

export const LEAD_NOTICE = {
  subject: (name: string) => `New lead: ${name}`,
  activityReason: "The new lead email did not go. The lead is saved.",
} as const;

export function leadLink(leadId: string, origin: string = APP_ORIGIN): string {
  return `${origin.replace(/\/+$/, "")}/leads/${leadId}`;
}

export function leadNoticeText(input: {
  name: string;
  email: string;
  note: string | null;
  link: string;
}): string {
  return [
    `${input.name} sent you a message from your page.`,
    "",
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    "",
    "What they need:",
    input.note?.trim() || "They did not write a note.",
    "",
    `Open the lead: ${input.link}`,
  ].join("\n");
}

type TenantsRow = {
  notify_email: string | null;
  business_name: string;
  business_phone: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  booking_link: string | null;
  logo_url: string | null;
};

async function recordNoticeFailure(
  admin: SupabaseClient,
  input: { tenantId: string; leadId: string; leadName: string; reason: string },
): Promise<void> {
  await recordActivity({
    tenantId: input.tenantId,
    actor: { userId: null, name: "Automatic" },
    action: "lead.notice_failed",
    targetType: "lead",
    targetLabel: input.leadName,
    targetId: input.leadId,
    reason: `${LEAD_NOTICE.activityReason} (${input.reason})`,
  });
}

export async function sendNewLeadNotice(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    leadId: string;
    leadName: string;
    leadEmail: string;
    leadNote: string | null;
  },
): Promise<{ ok: boolean }> {
  const tenant = await admin
    .from("tenants")
    .select(
      "notify_email, business_name, business_phone, contact_phone, contact_email, booking_link, logo_url",
    )
    .eq("id", input.tenantId)
    .maybeSingle<TenantsRow>();
  const to = tenant.data?.notify_email?.trim() ?? "";
  if (tenant.error || !tenant.data || to === "") return { ok: true };

  const from = platformFromAddress();
  if (!from) {
    await recordNoticeFailure(admin, {
      tenantId: input.tenantId,
      leadId: input.leadId,
      leadName: input.leadName,
      reason: "sender_not_set",
    });
    return { ok: false };
  }

  const business = emailBusinessFacts(tenant.data as unknown as Tenant);
  const link = leadLink(input.leadId);
  let subject = LEAD_NOTICE.subject(input.leadName);
  let text = leadNoticeText({
    name: input.leadName,
    email: input.leadEmail,
    note: input.leadNote,
    link,
  });
  let html: string | undefined;

  const templates = await listEmailTemplates(admin, input.tenantId);
  const template = templates.ok
    ? templates.data.find((entry) => entry.kind === "new_leads")
    : undefined;
  if (template) {
    try {
      const rendered = await renderEmailTemplate(
        draftFromTemplate(template),
        business,
        { name: input.leadName, email: input.leadEmail },
        {
          "lead.note": input.leadNote?.trim() || "They did not write a note.",
          "lead.link": link,
        },
      );
      subject = rendered.subject || subject;
      text = rendered.text || text;
      html = rendered.html || undefined;
    } catch (cause) {
      await logHealthEvent(
        admin,
        new AppError("CRM_MAIL_SEND_FAILED", {
          detail: {
            stage: "lead-notice",
            reason: "template_render_failed",
            leadId: input.leadId,
            thrown: cause instanceof Error ? cause.message : String(cause),
          },
        }),
        { tenantId: input.tenantId, module: "mail" },
      );
    }
  }

  const sent = await sendMail(admin, {
    tenantId: input.tenantId,
    reason: LEAD_NOTICE_REASON,
    messageKey: `lead-notice:${input.leadId}`,
    draft: {
      from: { address: from, name: business.name || undefined },
      to: [to],
      subject,
      text,
      ...(html ? { html } : {}),
    },
  });
  if (!sent.ok) {
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_SEND_FAILED", {
        detail: {
          stage: "lead-notice",
          reason: sent.reason,
          leadId: input.leadId,
        },
      }),
      { tenantId: input.tenantId, module: "mail" },
    );
    await recordNoticeFailure(admin, {
      tenantId: input.tenantId,
      leadId: input.leadId,
      leadName: input.leadName,
      reason: sent.reason,
    });
    return { ok: false };
  }
  return { ok: true };
}
