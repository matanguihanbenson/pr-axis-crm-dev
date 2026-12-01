import { readModuleRunHealth } from "@/lib/db/module-health";
import { adminHealthResponse } from "@/lib/health/admin-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return adminHealthResponse(request, "module-health", (admin, window) =>
    readModuleRunHealth(admin, window),
  );
}
