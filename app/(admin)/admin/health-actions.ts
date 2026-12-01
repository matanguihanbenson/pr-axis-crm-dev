"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth/admin-context";
import { clearFailedLoginAttempts } from "@/lib/auth/login-attempts";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { resolveHealthEvent } from "@/lib/db/health";
import { AppError, describeError } from "@/lib/errors";

export type ClearLockoutResult = {
  error: string | null;
  notice: string | null;
  cleared: boolean;
};

const inputSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  eventId: z.string().uuid(),
});

export async function clearLoginLockout(
  email: string,
  eventId: string,
): Promise<ClearLockoutResult> {
  try {
    const { session, supabase } = await requireAdminContext();
    const parsed = inputSchema.safeParse({ email, eventId });
    if (!parsed.success) {
      return {
        error: "That health event has no email address to clear.",
        notice: null,
        cleared: false,
      };
    }

    const cleared = await clearFailedLoginAttempts(parsed.data.email);
    if (!cleared.ok) {
      return { error: describeError(cleared.error), notice: null, cleared: false };
    }

    if (cleared.data > 0) {
      await recordAuditOrThrow({
        actorId: session.userId,
        actorRole: session.profile.role,
        action: "login.lockout_cleared",
        targetType: "login_attempts",
        detail: { email: parsed.data.email, deleted: cleared.data },
      });
    }

    const resolved = await resolveHealthEvent(
      supabase,
      parsed.data.eventId,
      session.userId,
    );
    if (!resolved.ok) {
      return {
        error: `The lockout was cleared, but the health event was not resolved. ${describeError(resolved.error)}`,
        notice: null,
        cleared: cleared.data > 0,
      };
    }

    revalidatePath("/admin");
    return {
      error: null,
      notice:
        cleared.data > 0
          ? `Lockout cleared for ${parsed.data.email}.`
          : "No lockout found for that email.",
      cleared: cleared.data > 0,
    };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError
          ? describeError(cause)
          : "The lockout was not cleared.",
      notice: null,
      cleared: false,
    };
  }
}
