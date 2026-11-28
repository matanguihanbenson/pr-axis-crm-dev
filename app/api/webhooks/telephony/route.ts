import { NextResponse } from "next/server";
import { createContact, findContactId } from "@/lib/db/contacts";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { triggerMissedCall } from "@/lib/n8n/triggers";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { telephonyWebhookSchema } from "@/lib/utils/validation";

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

/** The base schema has every field optional, so the route requires the three a
 * call record cannot omit: who called, what happened, and which line it hit. */
const callSchema = telephonyWebhookSchema.refine(
  (value) => Boolean(value.From && value.CallStatus && (value.To || value.tenant)),
  { message: "A call payload needs From, CallStatus, and either To or tenant." },
);

async function readPayload(request: Request): Promise<Record<string, string>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const json = await request.json().catch(() => null);
    return typeof json === "object" && json !== null ? (json as Record<string, string>) : {};
  }
  const form = await request.formData().catch(() => null);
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
  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { ok: false, code: "CRM_CONFIG_MISSING", message: "Service role is not configured." },
      { status: 503 },
    );
  }

  const parsed = callSchema.safeParse(await readPayload(request));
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

  const tenantQuery = admin
    .from("tenants")
    .select("id")
    .neq("status", "offboarded")
    .is("deleted_at", null);

  const tenant = payload.tenant
    ? await tenantQuery.eq("slug", payload.tenant).maybeSingle<{ id: string }>()
    : payload.To
      ? await tenantQuery.eq("phone_number", payload.To).maybeSingle<{ id: string }>()
      : { data: null, error: null };

  if (tenant.error) {
    return NextResponse.json(
      { ok: false, code: "CRM_WORKFLOW_FAILED", message: tenant.error.message },
      { status: 500 },
    );
  }
  if (!tenant.data) {
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_TENANT_NOT_FOUND",
        message: "No tenant owns that number or slug.",
      },
      { status: 404 },
    );
  }

  // An off module must not write inbound data either, so the check comes
  // before the contact lookup and creation, not just before the trigger.
  const moduleRow = await admin
    .from("tenant_modules")
    .select("enabled")
    .eq("tenant_id", tenant.data.id)
    .eq("module_id", "missed_call")
    .maybeSingle<{ enabled: boolean }>();
  if (!moduleRow.data?.enabled) {
    return NextResponse.json({
      ok: true,
      ignored: true,
      reason: "missed_call is off for this tenant.",
    });
  }

  const found = await findContactId(admin, tenant.data.id, "phone", from);
  if (!found.ok) {
    return NextResponse.json(
      { ok: false, code: found.error.code, message: found.error.message },
      { status: 500 },
    );
  }

  let contactId = found.data;
  if (!contactId) {
    // A call has no name attached, and contacts.name is required, so the caller
    // number is the only identifier the record can carry.
    const created = await createContact(admin, tenant.data.id, {
      name: from,
      phone: from,
      source: "missed_call",
      stage: "New",
    });
    if (!created.ok) {
      return NextResponse.json(
        { ok: false, code: created.error.code, message: created.error.message },
        { status: 500 },
      );
    }
    contactId = created.data.id;
  }

  const trigger = await triggerMissedCall(admin, tenant.data.id, contactId);
  return NextResponse.json({ ok: true, contactId, trigger });
}
