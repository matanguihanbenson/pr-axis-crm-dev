import { canonicalAddress } from "./address";

/**
 * The address the route budget is keyed on. A client can set any forwarded
 * header, so a header is trusted only when the host is known to overwrite it:
 * Vercel stamps `x-vercel-id` and rewrites `x-vercel-forwarded-for`, and a
 * reverse proxy sets `x-real-ip`. With neither marker every caller shares one
 * key, so a spoofed header cannot buy a fresh budget. The value is canonical,
 * so a second spelling of one address cannot buy a fresh budget either.
 */
export function resolveTrustedAddress(headers: Headers): string {
  const onVercel =
    Boolean(headers.get("x-vercel-id")) || process.env.VERCEL === "1";
  if (onVercel) {
    const value = headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
    if (value) return canonicalAddress(value);
  }

  const real = headers.get("x-real-ip")?.split(",")[0]?.trim();
  if (real) return canonicalAddress(real);

  return "unknown";
}
