import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/admin-context";
import type { Result } from "@/lib/db/result";
import { AppError, describeError } from "@/lib/errors";
import { isHealthWindow, type HealthWindow } from "@/lib/modules/health";
import { getAdminSupabase } from "@/lib/supabase/admin";

export async function adminHealthResponse<T>(
  request: Request,
  stage: string,
  read: (admin: SupabaseClient, window: HealthWindow) => Promise<Result<T>>,
): Promise<NextResponse> {
  try {
    await requireAdminContext();
    const admin = getAdminSupabase();
    if (!admin) {
      return NextResponse.json(
        { code: "CRM_CONFIG_MISSING", message: "The service role is not configured." },
        { status: 503 },
      );
    }

    const window = new URL(request.url).searchParams.get("window") ?? "daily";
    if (!isHealthWindow(window)) {
      return NextResponse.json(
        {
          code: "CRM_VALIDATION_FAILED",
          message: "Choose hourly, daily, weekly, monthly, or yearly.",
        },
        { status: 400 },
      );
    }

    const health = await read(admin, window);
    if (!health.ok) {
      return NextResponse.json(
        { code: health.error.code, message: describeError(health.error) },
        { status: 500 },
      );
    }

    return NextResponse.json(health.data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (cause) {
    const error =
      cause instanceof AppError
        ? cause
        : new AppError("CRM_WORKFLOW_FAILED", {
            detail: {
              stage,
              message: cause instanceof Error ? cause.message : String(cause),
            },
          });
    console.error(`[${stage.replace(/-/g, "_")}_read_failed]`, error.code, error.message);
    return NextResponse.json(
      { code: error.code, message: describeError(error) },
      { status: error.code === "CRM_UNAUTHORIZED" ? 403 : 500 },
    );
  }
}
