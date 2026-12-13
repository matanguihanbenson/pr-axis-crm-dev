import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createLead } from "@/lib/db/contacts";
import { getTenantCredential } from "@/lib/db/credentials";
import { AppError, userMessage } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { triggerMissedCall } from "@/lib/n8n/triggers";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { telephonyWebhookSchema } from "@/lib/utils/validation";
import {
  claimTelephonyCall,
  completeTelephonyCall,
  releaseTelephonyCall,
} from "@/lib/db/telephony-replay";
import {
  verifyTelephonyWebhook,
  type TelephonySignatureFailureReason,
  type TelephonyWebhookProvider,
} from "@/lib/webhooks/telephony-signature";

/** An inbound call a person did not answer. Plivo and Twilio both use these. */
const MISSED_STATUSES = new Set([
  "no-answer",
  "busy",
  "failed",
  "cancel",
  "canceled",
  "cancelled",
  "timeout",
]);

const UNVERIFIED_MESSAGE = "The call could not be verified.";
const refusalLog = refusalHealthLogger({
  module: "missed_call",
  route: "/api/webhooks/telephony",
});

function unverified() {
  return NextResponse.json(
    { ok: false, code: "CRM_UNAUTHORIZED", message: UNVERIFIED_MESSAGE },
    { status: 401 },
  );
}

const PROVIDER_NAME: Record<TelephonyWebhookProvider, string> = {
  plivo: "Plivo",
  twilio: "Twilio",
};

/** Every reason this route can refuse a call, with or without a signature check. */
type RejectionReason =
  | TelephonySignatureFailureReason
  | "missing_credential"
  | "malformed_credential"
  | "credential_unreadable"
  | "missing_app_url"
  | "json_body"
  | "replay"
  | "duplicate";

/**
 * The health event is the admin's only record of a rejected call, so its
 * message names the check that failed and the fix. The provider still gets the
 * same generic 401, which never reveals which check failed.
 */
function failureMessage(provider: TelephonyWebhookProvider, reason: RejectionReason): string {
  const name = PROVIDER_NAME[provider];
  switch (reason) {
    case "missing_credential":
      return `This tenant has no ${name} credential, so the signature could not be checked and the call was rejected. Add the ${name} auth token in the tenant's credentials.`;
    case "malformed_credential":
      return `This tenant's ${name} credential is not in id:token form, so the signature could not be checked and the call was rejected. Re-save the ${name} auth token in the tenant's credentials.`;
    case "credential_unreadable":
      return `This tenant's ${name} credential could not be decrypted, so the signature could not be checked and the call was rejected. Check CREDENTIALS_ENCRYPTION_KEY, then re-save the ${name} auth token.`;
    case "missing_app_url":
      return `NEXT_PUBLIC_APP_URL is not set, so the signed webhook URL could not be rebuilt and every ${name} call is rejected. Set it to the app's public origin and restart the server.`;
    case "json_body":
      return `A ${name} webhook arrived as JSON, so there were no form fields to verify and the call was rejected. Configure the provider to send form-encoded fields.`;
    case "missing_nonce":
      return `A ${name} webhook carried no signature nonce, so the call was rejected. Check that the provider sends the V3 nonce header.`;
    case "missing_signature":
      return `A ${name} webhook carried no signature header, so the call was rejected. Check that the provider signs this webhook URL.`;
    case "signature_mismatch":
      return `A ${name} webhook signature did not match this tenant's stored auth token, so the call was rejected. Check that the tenant's auth token matches the provider.`;
    case "replay":
      return `A ${name} webhook replayed a call this tenant already processed, so the duplicate was rejected and no second text or automation ran. Check whether the provider delivered the same call twice.`;
    case "duplicate":
      return `A ${name} webhook sent the same call again while the first attempt was still running, so the duplicate was rejected and no second text or automation ran. Check whether the provider timed out and retried the call.`;
  }
}

function rejectionCode(
  reason: RejectionReason,
): "CRM_CONFIG_MISSING" | "CRM_UNAUTHORIZED" {
  switch (reason) {
    case "missing_credential":
    case "malformed_credential":
    case "credential_unreadable":
    case "missing_app_url":
      return "CRM_CONFIG_MISSING";
    default:
      return "CRM_UNAUTHORIZED";
  }
}

/**
 * One refusal path for every verification failure: a cause-named health event
 * for the admin, the same generic 401 body for the caller, and no write.
 */
async function rejectUnverified(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    provider: TelephonyWebhookProvider;
    reason: RejectionReason;
    cause?: unknown;
  },
): Promise<NextResponse> {
  const error = new AppError(rejectionCode(input.reason), {
    detail: {
      stage: "telephony-webhook",
      provider: input.provider,
      reason: input.reason,
      ...(input.cause === undefined
        ? {}
        : {
            thrown:
              input.cause instanceof Error ? input.cause.message : String(input.cause),
          }),
    },
    module: "missed_call",
    message: failureMessage(input.provider, input.reason),
  });
  await logHealthEvent(admin, error, {
    tenantId: input.tenantId,
    module: "missed_call",
  });
  return unverified();
}

/**
 * Give a claim back after an attempt delivered no automation, so the next
 * provider retry can process the call. A failed release is a health event: the
 * call stays claimed until its lease expires, which delays but never duplicates
 * the automation.
 */
async function releaseClaim(
  admin: SupabaseClient,
  tenantId: string,
  key: string,
): Promise<void> {
  const released = await releaseTelephonyCall(admin, key);
  if (released.ok) return;

  const error = new AppError("CRM_WORKFLOW_FAILED", {
    detail: { stage: "telephony-webhook-release", thrown: released.error },
    module: "missed_call",
    message:
      "The missed call was claimed for processing but its claim could not be released, so a provider retry is rejected until the claim expires in five minutes. Check the system_settings table and the service-role connection.",
  });
  await logHealthEvent(admin, error, { tenantId, module: "missed_call" });
}

/** The base schema has every field optional, so the route requires the three a
 * call record cannot omit: who called, what happened, and which line it hit. */
const callSchema = telephonyWebhookSchema.refine(
  (value) => Boolean(value.From && value.CallStatus && (value.To || value.tenant)),
  { message: "A call payload needs From, CallStatus, and either To or tenant." },
);

/**
 * The body is already read and capped by `guardRequest`. This only parses the
 * bounded text, so no size, slow body, or chunked body reaches the parser.
 */
async function readPayload(
  text: string,
  json: unknown,
  contentType: string,
): Promise<Record<string, string>> {
  if (contentType.includes("application/json")) {
    return typeof json === "object" && json !== null
      ? (json as Record<string, string>)
      : {};
  }

  const form = await new Response(text, {
    headers: { "content-type": contentType },
  })
    .formData()
    .catch(() => null);
  if (!form) return {};
  const entries: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") entries[key] = value;
  }
  return entries;
}

/**
 * Provider webhook for the missed-call path (spec 14.1). The provider posts form
 * fields, so this route builds the lead-shaped payload the parent workflow
 * expects instead of forwarding the raw call record to n8n.
 *
 * The provider calls this URL without a tenant session, so the tenant comes from
 * the `tenant` field or the called number, never from the caller.
 */
export async function POST(request: Request) {
  // SEC-302. The body is read through the shared guard with a 16 KiB cap, and
  // the arrival count runs in the proxy, so no size or volume reaches a parse.
  const guarded = await guardRequest(request, {
    maxBytes: 16 * 1024,
    timeoutMs: 10_000,
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return NextResponse.json(
      { ok: false, code: guarded.refusal.code, message: guarded.refusal.message },
      { status: guarded.refusal.status },
    );
  }

  const admin = getAdminSupabase();
  if (!admin) {
    // Nothing can be verified without the service role, so refuse without
    // naming the misconfiguration to the caller.
    return NextResponse.json(
      { ok: false, code: "CRM_CONFIG_MISSING", message: UNVERIFIED_MESSAGE },
      { status: 503 },
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  const fields = await readPayload(guarded.text, guarded.json, contentType);
  const parsed = callSchema.safeParse(fields);
  if (!parsed.success) {
    const error = new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        stage: "telephony-webhook",
        issues: parsed.error.issues.map((issue) => issue.path.join(".")),
      },
    });
    await logHealthEvent(admin, error);
    return NextResponse.json(
      {
        ok: false,
        code: error.code,
        message: "The call payload did not match the contract.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }

  const payload = parsed.data;
  const callStatus = (payload.CallStatus ?? "").toLowerCase();
  const direction = (payload.Direction ?? "inbound").toLowerCase();

  if (direction !== "inbound" || !MISSED_STATUSES.has(callStatus)) {
    return NextResponse.json({
      ok: true,
      ignored: true,
      reason: "Not an unanswered inbound call.",
    });
  }

  const from = payload.From?.trim();
  if (!from) {
    return NextResponse.json(
      { ok: false, code: "CRM_VALIDATION_FAILED", message: "The call has no caller number." },
      { status: 400 },
    );
  }

  // The arrival count is durable and keyed on the trusted address, so one
  // caller cannot cycle tenant slugs to buy a fresh budget.
  const identifier = payload.tenant ?? payload.To ?? "unknown";

  const tenant = payload.tenant
    ? await admin
        .from("tenants")
        .select("id, provider")
        .neq("status", "offboarded")
        .is("deleted_at", null)
        .eq("slug", payload.tenant)
        .maybeSingle<{ id: string; provider: "plivo" | "twilio" }>()
    : payload.To
      ? await admin
          .from("tenants")
          .select("id, provider")
          .neq("status", "offboarded")
          .is("deleted_at", null)
          .eq("phone_number", payload.To)
          .maybeSingle<{ id: string; provider: "plivo" | "twilio" }>()
      : { data: null, error: null };

  if (tenant.error) {
    const error = new AppError("CRM_WORKFLOW_FAILED", {
      detail: { stage: "telephony-webhook-tenant", thrown: tenant.error.message },
      module: "missed_call",
      message:
        "The tenant lookup failed, so the call could not be verified and was rejected. Check the tenants table and the service-role connection.",
    });
    await logHealthEvent(admin, error, { module: "missed_call" });
    return unverified();
  }
  if (!tenant.data) {
    // The reply is the same 401 body as a failed signature, so a caller cannot
    // tell an unknown number or slug from a real one. The admin still learns
    // the cause from the health event.
    const error = new AppError("CRM_TENANT_NOT_FOUND", {
      detail: {
        stage: "telephony-webhook-tenant-lookup",
        identifier,
      },
      module: "missed_call",
      message:
        "A telephony webhook named a tenant that does not exist, so the call could not be verified and was rejected. Check the tenant slug and the business phone number the provider sends.",
    });
    await logHealthEvent(admin, error, { module: "missed_call" });
    return unverified();
  }

  let credential: Awaited<ReturnType<typeof getTenantCredential>>;
  try {
    credential = await getTenantCredential(admin, tenant.data.id, tenant.data.provider);
  } catch (cause) {
    return rejectUnverified(admin, {
      tenantId: tenant.data.id,
      provider: tenant.data.provider,
      reason: "credential_unreadable",
      cause,
    });
  }

  const credentialParts = credential?.value.split(":") ?? [];
  const authToken = credentialParts[1];
  if (!credentialParts[0] || !authToken) {
    return rejectUnverified(admin, {
      tenantId: tenant.data.id,
      provider: tenant.data.provider,
      reason: credential ? "malformed_credential" : "missing_credential",
    });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ?? "";
  if (!appUrl) {
    return rejectUnverified(admin, {
      tenantId: tenant.data.id,
      provider: tenant.data.provider,
      reason: "missing_app_url",
    });
  }

  if (contentType.includes("application/json")) {
    return rejectUnverified(admin, {
      tenantId: tenant.data.id,
      provider: tenant.data.provider,
      reason: "json_body",
    });
  }

  // Verify the raw form fields, not the parsed payload: the schema drops
  // fields such as CallSid that the provider included in its signature.
  const verified = verifyTelephonyWebhook(tenant.data.provider, authToken, {
    url: `${appUrl}/api/webhooks/telephony`,
    params: fields,
    headers: request.headers,
  });
  if (!verified.ok) {
    return rejectUnverified(admin, {
      tenantId: tenant.data.id,
      provider: tenant.data.provider,
      reason: verified.reason,
    });
  }

  // An off module must not write inbound data either, so the check comes
  // before the contact lookup and creation, not just before the trigger.
  const moduleRow = await admin
    .from("tenant_modules")
    .select("enabled")
    .eq("tenant_id", tenant.data.id)
    .eq("module_id", "missed_call")
    .maybeSingle<{ enabled: boolean }>();
  if (moduleRow.error) {
    const error = new AppError("CRM_WORKFLOW_FAILED", {
      detail: { stage: "telephony-webhook-module", thrown: moduleRow.error.message },
      module: "missed_call",
      message:
        "The missed_call module state could not be read, so the call was rejected and nothing was written. Check the tenant_modules table and the service-role connection.",
    });
    await logHealthEvent(admin, error, {
      tenantId: tenant.data.id,
      module: "missed_call",
    });
    return unverified();
  }
  if (!moduleRow.data?.enabled) {
    // Nothing is claimed or written for an ignored call, so a retry after the
    // module is enabled still processes normally.
    return NextResponse.json({
      ok: true,
      ignored: true,
      reason: "missed_call is off for this tenant.",
    });
  }

  // A provider may retry the same call, and an attacker can replay a captured
  // request; both must map to one ledger row. A provider call id survives a
  // retry that regenerates a Plivo nonce, so it is the idempotency identity;
  // a payload without one falls back to the accepted signature. The check sits
  // immediately before the first business write, so a duplicate never creates
  // a contact or reaches n8n.
  const callId = payload.CallSid ?? payload.CallUUID;
  const callKey = `${tenant.data.id}:${
    callId ? `call:${callId}` : `signature:${verified.replayKey}`
  }`;

  const claim = await claimTelephonyCall(admin, callKey);
  if (!claim.ok) {
    const error = new AppError("CRM_WORKFLOW_FAILED", {
      detail: { stage: "telephony-webhook-replay", thrown: claim.error },
      module: "missed_call",
      message:
        "The telephony call ledger could not be claimed, so the call was rejected and nothing was written. Check the system_settings table and the service-role connection.",
    });
    await logHealthEvent(admin, error, {
      tenantId: tenant.data.id,
      module: "missed_call",
    });
    return unverified();
  }
  if (claim.state !== "new") {
    return rejectUnverified(admin, {
      tenantId: tenant.data.id,
      provider: tenant.data.provider,
      reason: claim.state === "processed" ? "replay" : "duplicate",
    });
  }

  // A call has no name attached, and contacts.name is required, so the caller
  // number is the only identifier the record can carry.
  const lead = await createLead(admin, tenant.data.id, {
    name: from,
    phone: from,
    source: "phone",
  });
  if (!lead.ok) {
    await releaseClaim(admin, tenant.data.id, callKey);
    return NextResponse.json(
      { ok: false, code: lead.error.code, message: lead.error.message },
      { status: 500 },
    );
  }
  const contactId = lead.data.created
    ? lead.data.contact.id
    : lead.data.duplicate.id;

  // The call key names this event, so a provider retry reuses one run and a
  // second call from the same person gets its own (review 5, finding 1).
  const trigger = await triggerMissedCall(admin, tenant.data.id, contactId, callKey);
  if (trigger.delivered) {
    // Only a delivered automation closes the call. From here a retry is a
    // duplicate and must not send a second text.
    const completed = await completeTelephonyCall(admin, callKey);
    if (!completed.ok) {
      const error = new AppError("CRM_WORKFLOW_FAILED", {
        detail: {
          stage: "telephony-webhook-complete",
          thrown: completed.error,
        },
        module: "missed_call",
        message:
          "The missed call was delivered to n8n but could not be marked processed, so a provider retry in the next 24 hours could run the automation again. Check the system_settings table and the service-role connection.",
      });
      await logHealthEvent(admin, error, {
        tenantId: tenant.data.id,
        module: "missed_call",
        workflow: "missed_call",
      });
    }
  } else {
    // The attempt stored a contact but delivered no automation, so the claim
    // is given back; a provider retry can then finish the automation instead
    // of being rejected as a duplicate.
    await releaseClaim(admin, tenant.data.id, callKey);
  }
  return NextResponse.json({ ok: true, contactId, trigger });
}
