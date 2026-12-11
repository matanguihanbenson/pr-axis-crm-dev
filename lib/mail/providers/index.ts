import "server-only";

import { getSecretSystemSetting } from "@/lib/db/systemSettings";
import { PLATFORM_RESEND_KEY } from "@/lib/email/resend";
import { createResendProvider } from "./resend";
import type { MailProvider } from "./types";

/**
 * The one default provider. The key is read from the encrypted platform
 * setting only, never from a plain variable, and it stays inside the adapter.
 */
export async function resolveMailProvider(): Promise<
  { ok: true; provider: MailProvider } | { ok: false; reason: "no_key" }
> {
  const key = (await getSecretSystemSetting(PLATFORM_RESEND_KEY))?.trim() || null;
  if (!key) return { ok: false, reason: "no_key" };
  return { ok: true, provider: createResendProvider({ apiKey: key }) };
}
