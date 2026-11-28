import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { n8nLogSchema } from "@/lib/utils/validation";

/** Constant-time key comparison, so the header check leaks no timing signal. */
function keyMatches(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * n8n to platform write-back (spec 14.2). Validates X-N8N-Key, then records the
 * send in messages and the run in workflow_runs. The platform is the source of
 * truth for what the client sees.
 */
export async function POST(request: Request) {
  if (!keyMatches(request.headers.get("x-n8n-key"), process.env.N8N_API_KEY)) {
    return NextResponse.json(
      { ok: false, code: "CRM_UNAUTHORIZED", message: "Missing or invalid X-N8N-Key." },
      { status: 401 },
    );
  }

  const json = await request.json().catch(() => null);
  const parsed = n8nLogSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message: "The write-back payload did not match the contract.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { ok: false, code: "CRM_CONFIG_MISSING", message: "Service role is not configured." },
      { status: 503 },
    );
  }

  const payload = parsed.data;

  const { data: tenant, error: tenantError } = await admin
    .from("tenants")
    .select("id")
    .eq("id", payload.tenantId)
    .maybeSingle();

  if (tenantError || !tenant) {
    return NextResponse.json(
      { ok: false, code: "CRM_TENANT_NOT_FOUND", message: "That tenant does not exist." },
      { status: 404 },
    );
  }

  if (payload.channel && payload.body && payload.leadId && payload.status !== "skipped") {
    const { error } = await admin.from("messages").insert({
      tenant_id: payload.tenantId,
      contact_id: payload.leadId,
      channel: payload.channel,
      direction: "outbound",
      body: payload.body,
      subject: payload.subject ?? null,
      status: payload.status === "failed" ? "failed" : "sent",
      provider_message_id: payload.providerMessageId ?? null,
      provider_error: payload.providerError ?? null,
      workflow: payload.workflow,
      sent_at: payload.sentAt ?? new Date().toISOString(),
    });

    if (error) {
      return NextResponse.json(
        { ok: false, code: "CRM_WORKFLOW_FAILED", message: error.message },
        { status: 500 },
      );
    }
  }

  const { error: runError } = await admin.from("workflow_runs").insert({
    tenant_id: payload.tenantId,
    contact_id: payload.leadId ?? null,
    workflow: payload.workflow,
    event: payload.event,
    channel: payload.channel ?? null,
    status: payload.status,
    detail: {
      providerMessageId: payload.providerMessageId ?? null,
      providerError: payload.providerError ?? null,
    },
    n8n_execution_id: payload.n8nExecutionId ?? null,
  });

  if (runError) {
    return NextResponse.json(
      { ok: false, code: "CRM_WORKFLOW_FAILED", message: runError.message },
      { status: 500 },
    );
  }

  if (payload.providerError) {
    await admin.from("health_events").insert({
      tenant_id: payload.tenantId,
      code: payload.channel === "email" ? "CRM_EMAIL_SEND_FAILED" : "CRM_SMS_SEND_FAILED",
      workflow: payload.workflow,
      severity: "warning",
      message: `The provider rejected a send in ${payload.workflow}.`,
      detail: { providerError: payload.providerError, to: payload.to ?? null },
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
    });
  }

  return NextResponse.json({ ok: true });
}
