import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { parseN8nAddress, testN8nConnection } from "@/lib/n8n/config";

const bodySchema = z.object({ address: z.string().max(500) });

const RECENT_TESTS = new Map<string, number[]>();
const TEST_LIMIT = 10;
const TEST_WINDOW_MS = 60_000;

function rateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (RECENT_TESTS.get(userId) ?? []).filter((at) => now - at < TEST_WINDOW_MS);
  recent.push(now);
  RECENT_TESTS.set(userId, recent);
  return recent.length > TEST_LIMIT;
}

/**
 * Test connection (n8n webhook settings spec 9). It tests the value typed in
 * the field, saved or not, and never writes: no setting, no health event, no
 * trigger. The counter is per process, so a redeploy resets it.
 */
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session.ok) {
    return NextResponse.json(
      { ok: false, code: session.error.code, message: session.error.message },
      { status: 401 },
    );
  }

  if (rateLimited(session.data.userId)) {
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_RATE_LIMITED",
        message: new AppError("CRM_RATE_LIMITED").message,
      },
      { status: 429 },
    );
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "CRM_VALIDATION_FAILED", message: "The test request did not match the contract." },
      { status: 400 },
    );
  }

  const address = parseN8nAddress(parsed.data.address);
  if (!address.ok) {
    return NextResponse.json(
      { ok: false, code: "CRM_VALIDATION_FAILED", message: address.error },
      { status: 400 },
    );
  }
  if (!address.value) {
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message: "Enter an address starting with http:// or https://.",
      },
      { status: 400 },
    );
  }

  const result = await testN8nConnection(address.value);

  const message =
    result.ok && result.status != null
      ? `n8n is reachable (${result.status}, ${result.latencyMs}ms).`
      : result.failure === "timeout"
        ? "The address did not answer within 10 seconds. Check n8n is running."
        : result.status != null
          ? `n8n answered with status ${result.status}. Check the address.`
          : "Could not reach that address. Check it is correct and that n8n is running.";

  return NextResponse.json({
    ok: result.ok,
    status: result.status,
    latencyMs: result.latencyMs,
    message,
  });
}
