import { canonicalAddress } from "@/lib/http/address";

/**
 * Vercel overwrites x-forwarded-for and also supplies x-vercel-forwarded-for,
 * which survives an upstream proxy. Prefer Vercel's own header, then x-real-ip.
 * The forwarded chain is a last resort, used only when neither trusted header
 * is present. Every form is canonical, so one caller cannot double its failed
 * count by writing the same address two ways.
 */
export function resolveClientIp(headers: Headers): string {
  for (const name of ["x-vercel-forwarded-for", "x-real-ip"] as const) {
    const value = headers.get(name)?.split(",")[0]?.trim();
    if (value) return canonicalAddress(value);
  }

  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return canonicalAddress(forwarded);
}
