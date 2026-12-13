import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { parseN8nAddress, testN8nConnection } from "@/lib/n8n/config";

const bodySchema = z.object({ address: z.string().max(500) });

const refusalLog = refusalHealthLogger({ route: "/api/admin/n8n/test" });

/**
 * Test connection (n8n webhook settings spec 9). It tests the value typed in
 * the field, saved or not, and never writes: no setting, no health event, no
 * trigger. The count is durable and keyed on the trusted address by the proxy
 * precheck.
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
