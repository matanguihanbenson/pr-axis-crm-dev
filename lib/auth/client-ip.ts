import { resolveTrustedAddress } from "@/lib/http/client-address";

/**
 * One address key for the sign-in lock and the action guards, shared with the
 * route budget. A header the visitor can set is not trusted. With no trusted
 * address every caller shares "unknown", so a made-up header cannot buy a
 * fresh allowance.
 */
export function resolveClientIp(headers: Headers): string {
  return resolveTrustedAddress(headers);
}
