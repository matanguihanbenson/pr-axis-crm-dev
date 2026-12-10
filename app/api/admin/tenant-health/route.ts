import { readTenantRunHealth } from "@/lib/db/tenant-run-health";
import { adminHealthResponse } from "@/lib/health/admin-route";

export const dynamic = "force-dynamic";

function tenantIdFrom(request: Request) {
  return new URL(request.url).searchParams.get("tenantId") ?? "";
}

export async function GET(request: Request) {
  // The tenant check runs after the admin guard, so an anonymous caller gets a
  // refusal and learns nothing about the accepted query shape.
  return adminHealthResponse(
    request,
    "tenant-health",
    (admin, window) => readTenantRunHealth(admin, tenantIdFrom(request), window),
    (checked) => (tenantIdFrom(checked) ? null : "Choose a client."),
  );
}
