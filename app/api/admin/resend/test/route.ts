import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { testPlatformResendKey } from "@/lib/providers/platform";
import { createRateLimiter } from "@/lib/utils/rate-limit";

const bodySchema = z.object({ key: z.string().max(1000) });

const rateLimited = createRateLimiter(10, 60_000);

/**
 * Sends exactly one email, to the signed-in admin, so the key is proven end to
 * end. It never writes a setting and never mails a client.
 */
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session.ok) {
    return NextResponse.json(
      { ok: false, code: session.error.code, message: session.error.message },
      { status: 401 },
    );
  }

  if (rateLimited(`resend:${session.data.userId}`)) {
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

  const key = parsed.data.key.trim();
  if (!key) {
    return NextResponse.json({
      ok: false,
      message: "Resend rejected the key. Check it and try again.",
    });
  }

  const result = await testPlatformResendKey(key, session.data.email);

  const message = result.ok
    ? `Test email sent to ${session.data.email}.`
    : result.status === 401 || result.status === 403
      ? "Resend rejected the key. Check it and try again."
      : "Could not reach Resend. Check the key and try again.";

  return NextResponse.json({ ok: result.ok, message });
}
