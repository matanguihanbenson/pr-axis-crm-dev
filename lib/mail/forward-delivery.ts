import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import type { MailRow } from "@/lib/db/mail";
import { platformFromAddress } from "./test-message";
import { FORWARD_ADDRESS_REFUSAL, planForward } from "./forward";
import { sendMail } from "./send";
import type { MailProvider } from "./providers/types";

export type ForwardDelivery =
  | { ok: true; outboxId: string; duplicate: boolean }
  | { ok: false; reason: string; message?: string };

/**
 * A row that passed every inbound check goes out here, through the one send
 * path. A forward goes only to the business's saved alert address; any other
 * destination is refused before a provider is called. A business without an
 * address gets a failure record, never a row that reads as sent.
 */
export async function deliverForward(
  admin: SupabaseClient,
  input: { tenantId: string; row: MailRow; to?: string | readonly string[] },
  options: { provider?: MailProvider } = {},
): Promise<ForwardDelivery> {
  const fail = async (
    reason: string,
    detail: Record<string, unknown> = {},
    message?: string,
  ) => {
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_SEND_FAILED", {
        detail: {
          stage: "mail-forward",
          reason,
          mailId: input.row.id,
          ...detail,
          ...(message ? { message } : {}),
        },
      }),
      { tenantId: input.tenantId, module: "mail" },
    );
    return { ok: false as const, reason, ...(message ? { message } : {}) };
  };

  const tenant = await admin
    .from("tenants")
    .select("business_name, notify_email")
    .eq("id", input.tenantId)
    .maybeSingle<{ business_name: string; notify_email: string | null }>();
  if (tenant.error || !tenant.data) return fail("tenant_read_failed");

  const from = platformFromAddress();
  if (!from) return fail("sender_not_set");

  const saved = tenant.data.notify_email?.trim() ?? "";
  if (input.to === undefined && saved === "") return fail("no_forward_address");

  const destinations =
    input.to === undefined
      ? [saved]
      : Array.isArray(input.to)
        ? [...input.to]
        : [input.to as string];
  const planned = planForward({
    row: input.row,
    from: { address: from, name: tenant.data.business_name },
    to: destinations,
    allowed: saved === "" ? [] : [saved],
  });
  if (!planned.ok) {
    if (planned.reason === "address_not_allowed") {
      return fail("address_not_allowed", { to: destinations.join(", ") }, FORWARD_ADDRESS_REFUSAL);
    }
    return fail("not_forwarded", { state: input.row.state });
  }

  const sent = await sendMail(
    admin,
    {
      tenantId: input.tenantId,
      reason: "forward",
      messageKey: `forward:${input.row.provider_message_id}`,
      draft: planned.draft,
      threadKey: input.row.thread_key,
    },
    options.provider ? { provider: options.provider } : {},
  );
  if (!sent.ok) return fail(sent.reason, { send: sent.message }, sent.message);

  return { ok: true, outboxId: sent.outboxId, duplicate: sent.duplicate };
}
