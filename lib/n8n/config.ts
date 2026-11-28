import "server-only";

import { getSystemSetting } from "@/lib/db/systemSettings";

export const N8N_BASE_URL_KEY = "n8n_base_url";

/** The five webhook-triggered parent workflows (n8n webhook settings spec 8). */
export type N8nWebhookPath =
  | "missed-call"
  | "inquiry"
  | "booking-created"
  | "no-show"
  | "job-done";

export const N8N_WEBHOOK_PATHS: readonly N8nWebhookPath[] = [
  "missed-call",
  "inquiry",
  "booking-created",
  "no-show",
  "job-done",
];

export type N8nAddressSource = "settings" | "environment" | "none";

type ResolvedAddress = {
  /** What a trigger uses. */
  effective: string | null;
  /** Only a value saved in Settings; never the environment value. */
  saved: string | null;
  source: N8nAddressSource;
};

/**
 * The one precedence rule: a saved Settings value, then the environment
 * variable, then nothing. A stored value wins even when the variable is set to
 * something else, so a save applies to the next trigger with no redeploy.
 */
async function resolveAddress(): Promise<ResolvedAddress> {
  const stored = (await getSystemSetting(N8N_BASE_URL_KEY))?.trim();
  if (stored) {
    const saved = stored.replace(/\/+$/, "");
    return { effective: saved, saved, source: "settings" };
  }

  const env = process.env.N8N_WEBHOOK_BASE_URL?.trim();
  if (env) {
    return { effective: env.replace(/\/+$/, ""), saved: null, source: "environment" };
  }

  return { effective: null, saved: null, source: "none" };
}

export async function getN8nBaseUrl(): Promise<string | null> {
  return (await resolveAddress()).effective;
}

/**
 * What the Settings tab shows: the saved value and which source is active. The
 * environment value itself never reaches the browser.
 */
export async function getN8nAddressView(): Promise<{
  savedValue: string | null;
  source: N8nAddressSource;
}> {
  const resolved = await resolveAddress();
  return { savedValue: resolved.saved, source: resolved.source };
}

export async function resolveN8nWebhookUrl(
  workflow: N8nWebhookPath,
  _tenant: { id: string } | null = null,
): Promise<string | null> {
  // G-003 stores each tenant's own parent webhook. Until that storage exists
  // the fixed path below is the whole address, and the payload's tenant tells
  // n8n which client the event belongs to.
  const base = await getN8nBaseUrl();
  if (!base) return null;
  return `${base}/webhook/${workflow}`;
}

/** Exact copy from the n8n webhook settings spec section 5. */
export function parseN8nAddress(
  raw: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: "" };

  if (!/^https?:\/\//i.test(trimmed)) {
    return { ok: false, error: "Enter an address starting with http:// or https://." };
  }

  const withoutSlash = trimmed.replace(/\/+$/, "");
  if (/\/webhook/i.test(withoutSlash)) {
    return {
      ok: false,
      error:
        "Paste the n8n address, not a workflow webhook. For example http://localhost:5679, without /webhook at the end.",
    };
  }

  if (withoutSlash.length > 200) {
    return { ok: false, error: "That address is too long. Check for a pasted extra part." };
  }

  return { ok: true, value: withoutSlash };
}

export type N8nTestResult = {
  ok: boolean;
  status: number | null;
  latencyMs: number;
  failure: "timeout" | "unreachable" | null;
};

/**
 * Proves the address reaches n8n: one GET to the health endpoint every n8n
 * instance already answers. It never posts to a webhook and never writes.
 */
export async function testN8nConnection(baseUrl: string): Promise<N8nTestResult> {
  const started = Date.now();

  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/healthz`, {
      method: "GET",
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });

    return {
      ok: response.ok,
      status: response.status,
      latencyMs: Date.now() - started,
      failure: null,
    };
  } catch (cause) {
    const timedOut =
      cause instanceof Error && (cause.name === "TimeoutError" || cause.name === "AbortError");
    return {
      ok: false,
      status: null,
      latencyMs: Date.now() - started,
      failure: timedOut ? "timeout" : "unreachable",
    };
  }
}
