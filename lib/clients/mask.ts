import "server-only";

/**
 * D-312 and `agents/reports/staff-data-policy.md`. Staff see a business and its
 * state, never the business's people. Where a staff job needs a person told
 * apart, the mask is built here, on the server, so the full value never leaves
 * it and no screen can show what it received.
 */
const DOT = "\u2022";

export function maskName(name: string): string {
  const first = name.trim().charAt(0).toUpperCase();
  return first ? `${first}${DOT.repeat(4)}` : DOT.repeat(4);
}

export function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const local = email.split("@")[0] ?? "";
  return `${local.charAt(0).toLowerCase()}${DOT.repeat(3)}@${DOT.repeat(3)}`;
}

export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 4 ? `${DOT.repeat(4)} ${digits.slice(-4)}` : DOT.repeat(4);
}
