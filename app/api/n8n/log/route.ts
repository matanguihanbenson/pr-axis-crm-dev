import { NextResponse } from "next/server";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { getN8nWritebackKey } from "@/lib/n8n/config";
import { AUTOMATIC_ACTOR, recordActivity } from "@/lib/db/activity";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { n8nLogSchema } from "@/lib/utils/validation";

/**
 * n8n to platform write-back (spec 14.2). Validates X-N8N-Key, then records the
 * send in messages and the run in workflow_runs. The platform is the source of
 * truth for what the client sees.
 */
const refusalLog = refusalHealthLogger({ module: "automation", route: "/api/n8n/log" });

export async function POST(request: Request) {
  const guarded = await guardRequest(request, {
    maxBytes: 64 * 1024,
    timeoutMs: 10_000,
    secret: { header: "x-n8n-key", expected: getN8nWritebackKey },
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return NextResponse.json(
      { ok: false, code: guarded.refusal.code, message: guarded.refusal.message },
      { status: guarded.refusal.status },
    );
  }

  // The key test proves the header without recording a message or a run.
  if (
    typeof guarded.json === "object" &&
    guarded.json !== null &&
    (guarded.json as { isTest?: unknown }).isTest === true
  ) {
    return NextResponse.json({ ok: true });
  }

  const parsed = n8nLogSchema.safeParse(guarded.json);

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

  // The key is shared by every tenant, so a write-back must not be able to
  // point a row at another tenant's contact.
  let contactName: string | null = null;
  if (payload.leadId) {
    const { data: contact, error: contactError } = await admin
      .from("contacts")
      .select("id, name")
      .eq("id", payload.leadId)
      .eq("tenant_id", payload.tenantId)
      .is("deleted_at", null)
      .maybeSingle<{ id: string; name: string }>();

    if (contactError) {
      return NextResponse.json(
        { ok: false, code: "CRM_WORKFLOW_FAILED", message: contactError.message },
        { status: 500 },
      );
    }
    if (!contact) {
      return NextResponse.json(
        { ok: false, code: "CRM_CONTACT_NOT_FOUND", message: "That contact does not exist in this tenant." },
        { status: 404 },
      );
    }
    contactName = contact.name;
  }

  // T-110. The run is minted by the app before n8n is called. A result closes
  // an open run exactly once: the update is atomic on status, so two results at
  // the same moment cannot both write a message.
  const { data: run, error: runLookupError } = await admin
    .from("workflow_runs")
    .select("id, status")
    .eq("run_id", payload.runId)
    .eq("tenant_id", payload.tenantId)
    .maybeSingle<{ id: string; status: string }>();

  if (runLookupError) {
    return NextResponse.json(
      { ok: false, code: "CRM_WORKFLOW_FAILED", message: runLookupError.message },
      { status: 500 },
    );
  }
  if (!run) {
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message: "That run is not open. A result needs a run this app started.",
      },
      { status: 409 },
    );
  }
  if (run.status !== "open") {
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message: "This run was already recorded. The first result stands.",
      },
      { status: 409 },
    );
  }

  const { data: claimed, error: claimError } = await admin
    .from("workflow_runs")
    .update({
      contact_id: payload.leadId ?? null,
      channel: payload.channel ?? null,
      status: payload.status,
      detail: {
        providerMessageId: payload.providerMessageId ?? null,
        providerError: payload.providerError ?? null,
        durationMs: payload.durationMs ?? null,
      },
      n8n_execution_id: payload.n8nExecutionId ?? null,
    })
    .eq("tenant_id", payload.tenantId)
    .eq("id", run.id)
    .eq("status", "open")
    .select("id");

  if (claimError) {
    return NextResponse.json(
      { ok: false, code: "CRM_WORKFLOW_FAILED", message: claimError.message },
      { status: 500 },
    );
  }
  if (!claimed || claimed.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message: "This run was already recorded. The first result stands.",
      },
      { status: 409 },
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
      // Reopen the run, so a genuine retry can record the result instead of
      // being refused for a run that wrote no message.
      await admin
        .from("workflow_runs")
        .update({ status: "open", channel: null, n8n_execution_id: null, detail: {} })
        .eq("tenant_id", payload.tenantId)
        .eq("id", run.id);
      return NextResponse.json(
        { ok: false, code: "CRM_WORKFLOW_FAILED", message: error.message },
        { status: 500 },
      );
    }

    // One row per delivered message. A skipped or refused send never reaches
    // here, so the page never claims a send that did not leave.
    if (payload.status === "ok") {
      await recordActivity({
        tenantId: payload.tenantId,
        actor: AUTOMATIC_ACTOR,
        action: payload.channel === "email" ? "email.sent" : "message.sent",
        targetType: "contact",
        targetLabel: contactName ?? payload.to ?? "a contact",
        targetId: payload.leadId ?? null,
        source: payload.workflow,
      });
    }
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
