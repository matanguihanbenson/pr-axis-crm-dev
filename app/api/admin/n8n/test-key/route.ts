import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { testN8nWritebackKey } from "@/lib/n8n/config";
import { createRateLimiter } from "@/lib/utils/rate-limit";

const bodySchema = z.object({ key: z.string().max(1000) });

const rateLimited = createRateLimiter(10, 60_000);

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

  if (rateLimited(`n8n-key:${session.data.userId}`)) {
    return NextResponse.json(
      { ok: false, code: "CRM_RATE_LIMITED", message: new AppError("CRM_RATE_LIMITED").message },
      { status: 429 },
    );
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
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
