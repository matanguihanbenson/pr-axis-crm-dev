import "server-only";

import { getSystemSettings } from "@/lib/db/systemSettings";
import { MAIL_LIMIT_ROWS, parseMailLimitValue, type MailLimitRow } from "./limit-rows";

export type MailLimitView = MailLimitRow & { value: number | null };

/**
 * The stored rows, read in one statement. A stored value the gate cannot use
 * (missing, blank, letters, zero on a daily cap) reads as null, because the
 * gate refuses every send in that state. The row then shows `Not set`.
 */
export async function readMailLimitView(): Promise<MailLimitView[]> {
  const stored = await getSystemSettings(MAIL_LIMIT_ROWS.map((row) => row.key));

  return MAIL_LIMIT_ROWS.map((row) => {
    const raw = stored.get(row.key) ?? null;
    const parsed = raw === null ? null : parseMailLimitValue(row, raw);
    return { ...row, value: parsed?.ok ? parsed.value : null };
  });
}
