import { NextResponse } from "next/server";
import { readTenantRunHealth } from "@/lib/db/tenant-run-health";
import { adminHealthResponse } from "@/lib/health/admin-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const tenantId = new URL(request.url).searchParams.get("tenantId") ?? "";
  if (!tenantId) {
    return NextResponse.json(
      { code: "CRM_VALIDATION_FAILED", message: "Choose a client." },
      { status: 400 },
    );
  }

  return adminHealthResponse(request, "tenant-health", (admin, window) =>
    readTenantRunHealth(admin, tenantId, window),
  );
}
