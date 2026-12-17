import { createHmac, timingSafeEqual } from "node:crypto";

export type StandardWebhookResult =
  | { ok: true; json: unknown }
  | {
      ok: false;
      reason:
        | "missing_secret"
        | "missing_signature"
        | "malformed_signature"
        | "stale_timestamp"
        | "signature_mismatch"
        | "invalid_payload";
    };

const TOLERANCE_SECONDS = 300;

function secretKeys(secret: string): Buffer[] {
  const keys: Buffer[] = [Buffer.from(secret, "utf8")];
  if (secret.startsWith("whsec_")) {
    const decoded = Buffer.from(secret.slice("whsec_".length), "base64");
    if (decoded.length > 0) keys.unshift(decoded);
  }
  return keys;
}

function signatureMatches(expected: Buffer, provided: Buffer): boolean {
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

/**
 * Standard Webhooks (Svix) signature verification: the signature covers
 * `${id}.${timestamp}.${rawBody}`, with a five-minute tolerance and a `v1,`
 * prefix on each provided signature.
 */
export function verifyStandardWebhook(input: {
  rawBody: string;
  id: string | null | undefined;
  timestamp: string | null | undefined;
  signature: string | null | undefined;
  secret: string;
  nowMs?: number;
}): StandardWebhookResult {
  const secret = input.secret.trim();
  if (!secret) return { ok: false, reason: "missing_secret" };
  if (!input.signature?.trim()) return { ok: false, reason: "missing_signature" };

  const id = input.id?.trim() ?? "";
  const timestamp = input.timestamp?.trim() ?? "";
  if (!id || !/^\d+$/.test(timestamp)) {
    return { ok: false, reason: "malformed_signature" };
  }

  const now = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (Math.abs(now - Number(timestamp)) > TOLERANCE_SECONDS) {
    return { ok: false, reason: "stale_timestamp" };
  }

  const provided = input.signature
    .split(" ")
    .map((part) => part.trim())
    .filter((part) => part.startsWith("v1,"))
    .map((part) => part.slice(3))
    .filter(Boolean);
  if (provided.length === 0) return { ok: false, reason: "malformed_signature" };

  const payload = `${id}.${timestamp}.${input.rawBody}`;
  const keys = secretKeys(secret);
  const candidates = keys.flatMap((key) => [
    createHmac("sha256", key).update(payload).digest("base64"),
    createHmac("sha256", key).update(payload).digest("hex"),
  ]);
  const matched = provided.some((value) => {
    const bytes = Buffer.from(value);
    return candidates.some((candidate) => signatureMatches(Buffer.from(candidate), bytes));
  });
  if (!matched) return { ok: false, reason: "signature_mismatch" };

  try {
    return { ok: true, json: JSON.parse(input.rawBody) };
  } catch {
    return { ok: false, reason: "invalid_payload" };
  }
}
