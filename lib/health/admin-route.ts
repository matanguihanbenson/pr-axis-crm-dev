import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { requireAdminRequest } from "@/lib/auth/admin-context";
import type { Result } from "@/lib/db/result";
import { AppError, describeError } from "@/lib/errors";
import { isHealthWindow, type HealthWindow } from "@/lib/modules/health";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * The shared body of the admin health routes. The guard runs before any input
 * check, so a stranger cannot make the app announce a workflow failure or write
 * a health row: a refused request ends as a 403 and nothing else. `validate`
 * runs after the guard, so a missing query value is only named to an admin.
 */
export async function adminHealthResponse<T>(
  request: Request,
  stage: string,
  read: (admin: SupabaseClient, window: HealthWindow) => Promise<Result<T>>,
  validate?: (request: Request) => string | null,
): Promise<NextResponse> {
  try {
    await requireAdminRequest();
    const admin = getAdminSupabase();
    if (!admin) {
      return NextResponse.json(
        { code: "CRM_CONFIG_MISSING", message: "The service role is not configured." },
        { status: 503 },
      );
    }

    const invalid = validate?.(request) ?? null;
    if (invalid) {
      return NextResponse.json(
        { code: "CRM_VALIDATION_FAILED", message: invalid },
        { status: 400 },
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
    // A refusal is not a failure: it gets its status and writes no health row
    // and no false workflow line, so a real n8n incident stays visible.
    if (cause instanceof AppError && cause.code === "CRM_UNAUTHORIZED") {
      return NextResponse.json(
        { code: cause.code, message: describeError(cause) },
        { status: 403 },
      );
    }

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
      { status: 500 },
    );
  }
}
