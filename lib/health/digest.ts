import "server-only";

import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { sendPlatformEmail } from "@/lib/email/resend";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * SEC-107. The owner had no way to learn about an open health event without
 * opening Admin. This digest reads the open rows, including every policy
 * refusal the guard counted, and mails one plain summary to the address in
 * HEALTH_ALERT_EMAIL. It never carries a secret or a request body.
 */
export type HealthDigestRow = {
  code: string;
  module: string | null;
  severity: string;
  message: string;
  occurrences: number;
  last_seen_at: string;
};

export function buildHealthDigest(
  rows: HealthDigestRow[],
  now: Date = new Date(),
): { subject: string; body: string } | null {
  if (rows.length === 0) return null;

  const total = rows.reduce((sum, row) => sum + (row.occurrences ?? 1), 0);
  const lines = rows.map((row) => {
    const module = row.module ? ` [${row.module}]` : "";
    return `- ${row.code}${module}: ${row.occurrences ?? 1} time(s), last at ${row.last_seen_at}. ${row.message}`;
  });

  return {
    subject: `pr-axis health digest: ${rows.length} open event(s), ${total} occurrence(s)`,
    body: [
      `Open health events at ${now.toISOString()}.`,
      "This digest carries no secret and no request body.",
      "",
      ...lines,
    ].join("\n"),
  };
}

export type HealthDigestResult =
  | { ok: true; sent: true; count: number; occurrences: number }
  | { ok: true; sent: false; count: 0 }
  | { ok: false; sent: false; reason: "recipient" | "read" | "send" };

export async function sendHealthDigest(): Promise<HealthDigestResult> {
  const to = process.env.HEALTH_ALERT_EMAIL?.trim();
  if (!to) return { ok: false, sent: false, reason: "recipient" };

  const admin = getAdminSupabase();
  if (!admin) return { ok: false, sent: false, reason: "read" };

  const { data, error } = await admin
    .from("health_events")
    .select("code, module, severity, message, occurrences, last_seen_at")
    .is("resolved_at", null)
    .order("last_seen_at", { ascending: false })
    .limit(50)
    .returns<HealthDigestRow[]>();

  if (error) return { ok: false, sent: false, reason: "read" };

  const digest = buildHealthDigest(data ?? []);
  if (!digest) return { ok: true, sent: false, count: 0 };

  const mail = await sendPlatformEmail(to, digest.subject, digest.body);
  if (!mail.ok) {
    await logHealthEvent(
      admin,
      new AppError("CRM_CONFIG_MISSING", {
        detail: {
          reason: mail.skipped && mail.reason ? mail.reason : "send",
          surface: "health digest",
        },
        message:
          "The health digest could not be mailed. Set the platform Resend key and PLATFORM_EMAIL_FROM, and set HEALTH_ALERT_EMAIL to the owner's address.",
      }),
    );
    return { ok: false, sent: false, reason: "send" };
  }

  return {
    ok: true,
    sent: true,
    count: data?.length ?? 0,
    occurrences: (data ?? []).reduce((sum, row) => sum + (row.occurrences ?? 1), 0),
  };
}
