import { AppError } from "@/lib/errors";
import type { Tenant } from "@/lib/db/types";
import { plivoAdapter } from "./plivo";
import { twilioAdapter } from "./twilio";
import type { SendResult, SmsRequest, TelephonyAdapter } from "./types";

export { sendEmail } from "./resend";
export type { EmailRequest, SendResult, SmsRequest, TelephonyAdapter } from "./types";

/** Pick the adapter from the tenant's stored provider. Never hardcoded. */
export function getTelephonyAdapter(provider: Tenant["provider"]): TelephonyAdapter {
  return provider === "twilio" ? twilioAdapter : plivoAdapter;
}

/**
 * The one gate before any business SMS. An unapproved A2P registration blocks
 * the send and is logged, per spec 3.4 and QA gate 5.
 */
export function assertBusinessSmsAllowed(tenant: Pick<Tenant, "a2p_status">): void {
  if (tenant.a2p_status !== "approved" && tenant.a2p_status !== "not_required") {
    throw new AppError("CRM_SMS_NOT_REGISTERED", {
      detail: { a2pStatus: tenant.a2p_status },
    });
  }
}

export async function sendBusinessSms(
  tenant: Pick<Tenant, "provider" | "a2p_status">,
  credential: string,
  request: SmsRequest,
): Promise<SendResult> {
  assertBusinessSmsAllowed(tenant);
  return getTelephonyAdapter(tenant.provider).sendSms(credential, request);
}
