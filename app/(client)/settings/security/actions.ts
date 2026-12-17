"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getClientSession } from "@/lib/auth/session";
import { currentSessionId } from "@/lib/auth/session-security";
import { revokeAccountSession, revokeOtherAccountSessions } from "@/lib/db/sign-in-security";
import { AppError, toAppError } from "@/lib/errors";
import { failAction, logHealthEvent } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";

export type SessionSignOutResult =
  | { ok: true; signedOut: number }
  | { ok: false; error: string };

export async function signOutSessionAction(sessionId: unknown): Promise<SessionSignOutResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) {
      return { ok: false, error: "Your session ended. Sign in and try again." };
    }
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Role cannot sign out sessions" },
      });
    }

    const parsed = z.string().uuid().safeParse(sessionId);
    if (!parsed.success) {
      return { ok: false, error: "That session is not available. Reload the page and try again." };
    }

    const current = await currentSessionId();
    if (!current) {
      return {
        ok: false,
        error: "Your current session could not be confirmed. Reload the page and try again.",
      };
    }
    if (parsed.data === current) {
      return { ok: false, error: "Use Sign out to end this session." };
    }

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const revoked = await revokeAccountSession(admin, session.data.userId, parsed.data);
    if (!revoked.ok) throw revoked.error;
    if (revoked.data === 0) {
      const error = new AppError("CRM_SESSION_NOT_FOUND", {
        detail: { stage: "settings-security-sign-out", sessionId: parsed.data },
      });
      await logHealthEvent(admin, error, { tenantId, module: "auth" });
      return {
        ok: false,
        error: "That session was already signed out. Reload the page to see the current list.",
      };
    }

    revalidatePath("/settings/security");
    return { ok: true, signedOut: revoked.data };
  } catch (cause) {
    const error = toAppError(cause, "CRM_DATA_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "auth" },
        "The session was not signed out. Try again.",
      ),
    };
  }
}

export async function signOutOtherSessionsAction(): Promise<SessionSignOutResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) {
      return { ok: false, error: "Your session ended. Sign in and try again." };
    }
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Role cannot sign out sessions" },
      });
    }

    const current = await currentSessionId();
    if (!current) {
      return {
        ok: false,
        error: "Your current session could not be confirmed. Reload the page and try again.",
      };
    }

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const revoked = await revokeOtherAccountSessions(admin, session.data.userId, current);
    if (!revoked.ok) throw revoked.error;

    revalidatePath("/settings/security");
    return { ok: true, signedOut: revoked.data };
  } catch (cause) {
    const error = toAppError(cause, "CRM_DATA_FAILED");
    return {
      ok: false,
      error: await failAction(
        error,
        { tenantId, module: "auth" },
        "The other sessions were not signed out. Try again.",
      ),
    };
  }
}
