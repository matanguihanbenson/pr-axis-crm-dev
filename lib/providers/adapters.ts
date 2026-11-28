import "server-only";

import { facebookAdapter } from "./facebook";
import { gmailAdapter, googleCalendarAdapter } from "./google";
import { whatsappOAuthAdapter } from "./whatsapp-oauth";
import type { ProviderAdapter } from "./adapter";

const ADAPTERS: Record<string, ProviderAdapter> = {
  google: googleCalendarAdapter,
  gmail: gmailAdapter,
  facebook: facebookAdapter,
  whatsapp: whatsappOAuthAdapter,
};

/** A provider with no adapter is a manual-only row, which is not an error. */
export function adapterFor(slug: string): ProviderAdapter | null {
  return ADAPTERS[slug] ?? null;
}
