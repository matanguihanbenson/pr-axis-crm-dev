import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { testN8nWritebackKey } from "@/lib/n8n/config";

const bodySchema = z.object({ key: z.string().max(1000) });

const refusalLog = refusalHealthLogger({ route: "/api/admin/n8n/test-key" });

/**
 * Proves the typed write-back key against the platform's own write-back
 * endpoint with a test-marked payload, which records nothing. It never writes
 * a setting, a message, or a workflow run.
 */
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session.ok) {
    return NextResponse.json(
      { ok: false, code: session.error.code, message: session.error.message },
      { status: 401 },
    );
  }

  const guarded = await guardRequest(request, {
    maxBytes: 8 * 1024,
    timeoutMs: 10_000,
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return NextResponse.json(
      { ok: false, code: guarded.refusal.code, message: guarded.refusal.message },
      { status: guarded.refusal.status },
    );
  }

  const parsed = bodySchema.safeParse(guarded.json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message: "The test request did not match the contract.",
      },
      { status: 400 },
    );
  }

  const result = await testN8nWritebackKey(parsed.data.key.trim(), new URL(request.url).origin);

  const message = result.ok
    ? "Write-back key accepted."
    : result.rejected
      ? "Write-back key rejected. Check the key."
      : "Could not reach the write-back endpoint.";

  return NextResponse.json({ ok: result.ok, message });
}
