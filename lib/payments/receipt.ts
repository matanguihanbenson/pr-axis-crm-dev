import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { listEmailTemplates } from "@/lib/db/email-templates";
import { readModuleProduct } from "@/lib/db/module-store";
import type { Tenant } from "@/lib/db/types";
import {
  SAMPLE_CUSTOMER,
  type EmailBusinessFacts,
  type EmailTemplateDraft,
} from "@/lib/email-templates";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { emailBusinessFacts } from "@/lib/mail/email-template-facts";
import { renderEmailTemplate } from "@/lib/mail/email-template-render";
import { sendMail, type MailSendReason } from "@/lib/mail/send";
import { platformFromAddress } from "@/lib/mail/test-message";
import type { MailProvider } from "@/lib/mail/providers/types";
import { dayMonthWords, paymentMoneyWords, type PaymentCurrency } from "@/lib/payments/plan-change";
import type { PaymentKind } from "@/lib/payments/types";
import { PLAN_LABEL } from "@/lib/plans";

export type PaymentReceiptInput = {
  tenantId: string;
  orderId: string;
  email: string;
  kind: PaymentKind;
  plan: string | null;
  moduleCode: string | null;
  amountCents: number;
  currency: string;
  paidAt: string;
};

export type PaymentReceiptResult =
  | { ok: true; sent: boolean; duplicate: boolean; outboxId: string; usedTemplate: boolean }
  | { ok: false; reason: string };

export async function receiptPlanName(input: {
  kind: PaymentKind;
  plan: string | null;
  moduleCode: string | null;
}): Promise<string> {
  if (input.kind === "slot") return "Extra business slot";
  if (input.kind === "module_purchase") {
    if (input.moduleCode) {
      const product = await readModuleProduct(input.moduleCode);
      if (product.ok && product.data?.name) return product.data.name;
      return input.moduleCode;
    }
    return "Add-on module";
  }
  if (input.plan && input.plan in PLAN_LABEL) return PLAN_LABEL[input.plan as keyof typeof PLAN_LABEL];
  return "Plan";
}

export function receiptDateWords(paidAt: string, timeZone: string): string {
  const date = new Date(paidAt);
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  const { day, month } = ((): { day: number; month: number; year: number } => {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(safe);
      const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
      return { day: get("day"), month: get("month"), year: get("year") };
    } catch {
      return { day: safe.getUTCDate(), month: safe.getUTCMonth() + 1, year: safe.getUTCFullYear() };
    }
  })();
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  return `${day} ${months[Math.max(0, Math.min(11, month - 1))]} ${new Date(safe).getUTCFullYear()}`;
}

function fullDateWords(paidAt: string, timeZone: string): string {
  const date = new Date(paidAt);
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone,
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(safe);
  } catch {
    return dayMonthWords(safe.toISOString(), "UTC") + ` ${safe.getUTCFullYear()}`;
  }
}

export function defaultReceiptText(input: {
  businessName: string;
  amountWords: string;
  planName: string;
  dateWords: string;
}): string {
  return [
    `Thank you for your payment to ${input.businessName}.`,
    "",
    `Amount: ${input.amountWords}`,
    `Plan: ${input.planName}`,
    `Date: ${input.dateWords}`,
  ].join("\n");
}

/**
 * Send the receipt to the email entered at checkout, after the signed webhook
 * has confirmed the order. A saved receipt template uses the owner's logo,
 * colours, font and wording through the shared email builder; without one a
 * plain receipt with the amount, plan and date is sent.
 */
export async function sendPaymentReceipt(
  admin: SupabaseClient,
  input: PaymentReceiptInput,
  options: { provider?: MailProvider } = {},
): Promise<PaymentReceiptResult> {
  const email = input.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, reason: "invalid_email" };
  }
  const from = platformFromAddress();
  if (!from) {
    await logHealthEvent(
      admin,
      new AppError("CRM_CONFIG_MISSING", {
        detail: { stage: "payment-receipt", reason: "missing_from_address", orderId: input.orderId },
        module: "payments",
      }),
      { tenantId: input.tenantId, module: "payments" },
    );
    return { ok: false, reason: "missing_from_address" };
  }

  // Service role read of the paid tenant's business name, logo and timezone for the receipt email.
  const { data: rawTenant, error: tenantError } = await admin
    .from("tenants")
    .select("*")
    .eq("id", input.tenantId)
    .maybeSingle<Record<string, unknown>>();
  if (tenantError || !rawTenant) {
    await logHealthEvent(
      admin,
      new AppError("CRM_DATA_FAILED", {
        detail: { stage: "payment-receipt", reason: "tenant_not_found", orderId: input.orderId },
        module: "payments",
      }),
      { tenantId: input.tenantId, module: "payments" },
    );
    return { ok: false, reason: "tenant_not_found" };
  }
  const tenant = rawTenant as unknown as Tenant;
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const amountWords = paymentMoneyWords(input.amountCents, input.currency as PaymentCurrency);
  const planName = await receiptPlanName(input);
  const dateWords = fullDateWords(input.paidAt, timeZone);
  const values = {
    "payment.amount": amountWords,
    "payment.plan": planName,
    "payment.date": dateWords,
  };
  const business = emailBusinessFacts(tenant);

  let subject: string;
  let text: string;
  let html: string | undefined;
  let usedTemplate = false;

  const templates = await listEmailTemplates(admin, input.tenantId);
  const template = templates.ok
    ? templates.data.find((entry) => entry.kind === "receipt")
    : undefined;
  if (template) {
    try {
      const draft: EmailTemplateDraft = {
        name: template.name,
        kind: template.kind,
        subject: template.subject,
        blocks: template.blocks,
        accentColor: template.accentColor,
        font: template.font,
      };
      const rendered = await renderEmailTemplate(
        draft,
        business,
        { name: tenant.contact_name ?? business.name, email },
        values,
      );
      subject = rendered.subject;
      text = rendered.text;
      html = rendered.html;
      usedTemplate = true;
    } catch (cause) {
      await logHealthEvent(
        admin,
        new AppError("CRM_EMAIL_SEND_FAILED", {
          detail: {
            stage: "payment-receipt",
            reason: "template_render_failed",
            orderId: input.orderId,
            thrown: cause instanceof Error ? cause.message : String(cause),
          },
          module: "payments",
        }),
        { tenantId: input.tenantId, module: "payments" },
      );
      return { ok: false, reason: "template_render_failed" };
    }
  } else {
    subject = `Receipt from ${business.name || "pr-axis"}`;
    text = defaultReceiptText({
      businessName: business.name || "pr-axis",
      amountWords,
      planName,
      dateWords,
    });
  }

  const sent = await sendMail(
    admin,
    {
      tenantId: input.tenantId,
      reason: "receipt" as MailSendReason,
      messageKey: `receipt:${input.orderId}`,
      draft: {
        from: { address: from, name: business.name || undefined },
        to: [email],
        subject,
        text,
        ...(html ? { html } : {}),
      },
    },
    options,
  );
  if (!sent.ok) {
    await logHealthEvent(
      admin,
      new AppError("CRM_EMAIL_SEND_FAILED", {
        detail: {
          stage: "payment-receipt",
          reason: sent.reason,
          orderId: input.orderId,
          messageKey: `receipt:${input.orderId}`,
        },
        module: "payments",
      }),
      { tenantId: input.tenantId, module: "payments" },
    );
    return { ok: false, reason: sent.reason };
  }
  return {
    ok: true,
    sent: true,
    duplicate: sent.duplicate,
    outboxId: sent.outboxId,
    usedTemplate,
  };
}

export { SAMPLE_CUSTOMER };
