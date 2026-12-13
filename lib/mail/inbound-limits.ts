import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";

/**
 * The inbound day limits. The database holds the three counts and applies them
 * in one function, so every instance shares one budget. A refusal names the
 * setting key that stopped the mail, and the caller keeps the message as held.
 */
export type InboundLimitKey =
  | "mail_inbound_tenant_day"
  | "mail_inbound_sender_day"
  | "mail_inbound_global_day";

export type InboundReservation =
  | { allowed: true }
  | { allowed: false; reason: InboundLimitKey | "config" | "store" };

type ReserveRow = {
  allowed: boolean;
  reason: string | null;
  used_tenant_day: number;
  used_sender_day: number;
  used_global_day: number;
};

function isLimitKey(value: string | null): value is InboundLimitKey {
  return (
    value === "mail_inbound_tenant_day" ||
    value === "mail_inbound_sender_day" ||
    value === "mail_inbound_global_day"
  );
}

export async function reserveInboundMail(
  admin: SupabaseClient,
  tenantId: string,
  sender: string,
): Promise<InboundReservation> {
  let row: ReserveRow | null = null;
  let thrown: string | null = null;

  try {
    const { data, error } = await admin
      .rpc("reserve_inbound_mail", { p_tenant_id: tenantId, p_sender: sender })
      .single<ReserveRow>();
    if (error) thrown = error.message;
    else row = data;
  } catch (cause) {
    thrown = cause instanceof Error ? cause.message : String(cause);
  }

  if (!row) {
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_LIMIT_FAILED", {
        detail: { stage: "mail-inbound-reserve", tenantId, thrown: thrown ?? "no row returned" },
      }),
      { tenantId, module: "mail" },
    );
    return { allowed: false, reason: "store" };
  }

  if (row.allowed) return { allowed: true };

  const reason: InboundLimitKey | "config" = isLimitKey(row.reason) ? row.reason : "config";

  await logHealthEvent(
    admin,
    new AppError("CRM_MAIL_INBOUND_HELD", {
      detail: {
        stage: "mail-inbound-reserve",
        key: row.reason,
        usedTenantDay: row.used_tenant_day,
        usedSenderDay: row.used_sender_day,
        usedGlobalDay: row.used_global_day,
      },
    }),
    { tenantId, module: "mail" },
  );

  return { allowed: false, reason };
}
