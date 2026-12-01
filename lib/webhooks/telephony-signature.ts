import { createHmac, timingSafeEqual } from "node:crypto";

export type TelephonyWebhookProvider = "plivo" | "twilio";

/** Why a signature check failed. The route maps this to admin copy, never to the provider. */
export type TelephonySignatureFailureReason =
  | "missing_signature"
  | "missing_nonce"
  | "signature_mismatch";

export type TelephonySignatureResult =
  | { ok: true; replayKey: string }
  | { ok: false; reason: TelephonySignatureFailureReason };

type TelephonyWebhookInput = {
  url: string;
  params: Record<string, string>;
  headers: Pick<Headers, "get">;
};

/** The signed value both providers use: URL then alphabetically sorted name/value pairs. */
function signedValue(url: string, params: Record<string, string>): string {
  let value = url;
  for (const name of Object.keys(params).sort()) {
    value += name + (params[name] ?? "");
  }
  return value;
}

function hmac(algorithm: "sha1" | "sha256", secret: string, value: string): string {
  return createHmac(algorithm, secret).update(value).digest("base64");
}

function matches(expected: string, received: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(received);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Verifies the tenant provider's own scheme and names the failure, so the route
 * does not re-read the headers to guess the cause. A header for the other
 * provider is ignored. Plivo's Ma-V3 header only verifies against a signature
 * made with this tenant's token, because the main-account token is not stored.
 */
export function verifyTelephonyWebhook(
  provider: TelephonyWebhookProvider,
  authToken: string,
  { url, params, headers }: TelephonyWebhookInput,
): TelephonySignatureResult {
  if (provider === "twilio") {
    // Twilio: HMAC-SHA1 over the URL plus sorted form fields.
    const signature = headers.get("x-twilio-signature");
    if (!signature) return { ok: false, reason: "missing_signature" };
    const expected = hmac("sha1", authToken, signedValue(url, params));
    return matches(expected, signature)
      ? { ok: true, replayKey: signature }
      : { ok: false, reason: "signature_mismatch" };
  }

  // Plivo voice V3: HMAC-SHA256 over the URL, sorted fields, then the nonce.
  const v3 = headers.get("x-plivo-signature-v3");
  const maV3 = headers.get("x-plivo-signature-ma-v3");
  if (!v3 && !maV3) return { ok: false, reason: "missing_signature" };

  const nonce = headers.get("x-plivo-signature-v3-nonce");
  if (!nonce) return { ok: false, reason: "missing_nonce" };

  const expected = hmac("sha256", authToken, `${signedValue(url, params)}${nonce}`);
  const signatures = [v3, maV3].filter((value): value is string => Boolean(value));
  const accepted = signatures.find((signature) => matches(expected, signature));
  return accepted
    ? { ok: true, replayKey: accepted }
    : { ok: false, reason: "signature_mismatch" };
}
