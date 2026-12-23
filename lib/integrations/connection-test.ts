import "server-only";

import { getPlatformResendKey } from "@/lib/email/resend";
import type { ConnectionId } from "@/lib/integration-checks";
import { polarBaseUrl } from "@/lib/payments/polar";

/**
 * One safe read per connection. Nothing here writes, sends, charges or
 * messages: each call only asks the provider to list or read something the
 * key already owns. A connection with no safe read says so and stays untested.
 */
export type ConnectionCheck =
  | { ok: true }
  | { ok: false; message: string }
  | { ok: false; unsupported: true };

const TIMEOUT_MS = 8_000;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function messageFrom(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    const candidate =
      typeof record.message === "string"
        ? record.message
        : typeof record.error === "string"
          ? record.error
          : record.error && typeof record.error === "object"
            ? (record.error as Record<string, unknown>).message
            : null;
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return `The service answered with status ${status}.`;
}

async function readOnlyCall(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
): Promise<ConnectionCheck> {
  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.json().catch(() => null);
    if (response.ok) return { ok: true };
    return { ok: false, message: messageFrom(body, response.status) };
  } catch (cause) {
    const text = cause instanceof Error ? cause.message : String(cause);
    if (/timeout|aborted/i.test(text)) {
      return { ok: false, message: "The service did not answer in time." };
    }
    return { ok: false, message: "The service could not be reached." };
  }
}

export async function runConnectionCheck(
  connection: ConnectionId,
  fetchImpl: FetchLike = fetch,
): Promise<ConnectionCheck> {
  if (connection === "email") {
    const key = await getPlatformResendKey();
    if (!key) return { ok: false, message: "No email key is saved." };
    return readOnlyCall(fetchImpl, "https://api.resend.com/domains?limit=1", {
      method: "GET",
      headers: { Authorization: `Bearer ${key}` },
    });
  }

  if (connection === "telephony") {
    const authId = process.env.PLIVO_AUTH_ID?.trim();
    const token = process.env.PLIVO_AUTH_TOKEN?.trim();
    if (!authId || !token) return { ok: false, message: "No phone account is saved." };
    return readOnlyCall(fetchImpl, `https://api.plivo.com/v1/Account/${authId}/`, {
      method: "GET",
      headers: { Authorization: `Basic ${Buffer.from(`${authId}:${token}`).toString("base64")}` },
    });
  }

  if (connection === "whatsapp") {
    const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const numberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    if (!token || !numberId) return { ok: false, message: "No WhatsApp number is saved." };
    return readOnlyCall(
      fetchImpl,
      `https://graph.facebook.com/v21.0/${encodeURIComponent(numberId)}?fields=id`,
      { method: "GET", headers: { Authorization: `Bearer ${token}` } },
    );
  }

  if (connection === "payments") {
    const token = process.env.POLAR_ACCESS_TOKEN?.trim();
    const baseUrl = polarBaseUrl();
    if (!token || !baseUrl) return { ok: false, message: "No payments key is saved." };
    return readOnlyCall(fetchImpl, `${baseUrl}/products?limit=1`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  // Inbound mail is a webhook secret and file storage is a bucket setting. One
  // cannot be read back from the provider and the other has no provider to ask,
  // so neither gets an invented check.
  return { ok: false, unsupported: true };
}
