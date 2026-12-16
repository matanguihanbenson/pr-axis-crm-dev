"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  claimHeldMailRow,
  closeHeldMailRow,
  getHeldMailBody,
  getHeldMailRecord,
  markHeldMailSent,
  releaseHeldMailClaim,
  type HeldMailBody,
} from "@/lib/db/held-mail";
import { AppError } from "@/lib/errors";
import { failAction, logHealthEvent } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { deliverForward } from "@/lib/mail/forward-delivery";
import { HELD_COPY, heldRetryFailureText } from "@/lib/mail/held";
import { getAdminSupabase } from "@/lib/supabase/admin";

const idSchema = z.string().uuid();

export type HeldMailActionResult =
  | { ok: true; status: "sent" | "deleted"; message: string }
  | {
      ok: false;
      status: "already_deleted" | "already_gone" | "sending" | "failed" | "denied" | "missing";
      message: string;
    };

export type HeldMailBodyResult =
  | { ok: true; mail: HeldMailBody }
  | { ok: false; message: string };

async function actionContext(): Promise<
  | { ok: true; userId: string; tenantId: string }
  | { ok: false; message: string }
> {
  const session = await getClientSession();
  if (!session.ok) {
    return { ok: false, message: "Your session ended. Sign in and try again." };
  }
  if (!isClientRole(session.data.role) || !can(session.data.role, "contacts.write")) {
    return { ok: false, message: "You do not have permission to manage held mail." };
  }
  const admin = getAdminSupabase();
  if (!admin) {
    return { ok: false, message: "The app is not configured. Contact pr-axis." };
  }
  return { ok: true, userId: session.data.userId, tenantId: session.data.tenant.id };
}

function denied(message: string): HeldMailActionResult {
  return { ok: false, status: "denied", message };
}

/**
 * Retry one held message. The row is claimed as sending before the provider
 * call, so a delete and a second retry see the claim and stop. A provider
 * failure puts the row back in held with the reason.
 */
export async function retryHeldMailAction(messageId: string): Promise<HeldMailActionResult> {
  const context = await actionContext();
  if (!context.ok) return denied(context.message);

  const parsed = idSchema.safeParse(messageId);
  if (!parsed.success) {
    return { ok: false, status: "failed", message: "Choose a held message to try again." };
  }
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, status: "failed", message: "The app is not configured. Contact pr-axis." };

  const guarded = await guardAction(
    {
      scope: "held-mail-retry",
      key: context.userId,
      limit: 20,
      windowMs: 60_000,
      maxBytes: 1024,
      payload: { messageId: parsed.data },
      timeoutMs: 20_000,
    },
    async (): Promise<HeldMailActionResult> => {
      const found = await getHeldMailRecord(admin, {
        tenantId: context.tenantId,
        messageId: parsed.data,
      });
      if (!found.ok) {
        const message = await failAction(
          found.error,
          { tenantId: context.tenantId, module: "mail" },
          "This message could not be loaded. Reload the page and try again.",
        );
        return { ok: false, status: "failed", message };
      }
      const row = found.data;
      if (!row) {
        return { ok: false, status: "missing", message: "This message could not be found." };
      }
      if (row.resolution === "deleted" || row.resolution === "closed") {
        revalidatePath("/held-mail");
        return { ok: false, status: "already_deleted", message: HELD_COPY.alreadyDeleted };
      }
      if (
        row.resolution === "sent" ||
        row.resolution === "released" ||
        row.state === "forwarded" ||
        row.state === "forward_failed"
      ) {
        revalidatePath("/held-mail");
        return { ok: false, status: "already_gone", message: HELD_COPY.alreadyGone };
      }
      if ((row.state !== "held" && row.state !== "sending") || row.closed_at !== null) {
        return { ok: false, status: "missing", message: "This message could not be found." };
      }

      const claimed = await claimHeldMailRow(admin, {
        tenantId: context.tenantId,
        messageId: row.id,
        claimedBy: context.userId,
      });
      if (!claimed.ok) {
        const message = await failAction(
          claimed.error,
          { tenantId: context.tenantId, module: "mail" },
          "This message could not be tried again. Reload the page and try again.",
        );
        return { ok: false, status: "failed", message };
      }
      switch (claimed.data) {
        case "claimed":
          break;
        case "sending":
          revalidatePath("/held-mail");
          return { ok: false, status: "sending", message: HELD_COPY.alreadySending };
        case "deleted":
          revalidatePath("/held-mail");
          return { ok: false, status: "already_deleted", message: HELD_COPY.alreadyDeleted };
        case "gone":
          revalidatePath("/held-mail");
          return { ok: false, status: "already_gone", message: HELD_COPY.alreadyGone };
        case "missing":
          return { ok: false, status: "missing", message: "This message could not be found." };
        default:
          return { ok: false, status: "failed", message: "This message could not be tried again." };
      }

      const sent = await deliverForward(admin, {
        tenantId: context.tenantId,
        row: { ...row, state: "held" as const },
      });
      if (!sent.ok) {
        const released = await releaseHeldMailClaim(admin, {
          tenantId: context.tenantId,
          messageId: row.id,
          claimedBy: context.userId,
          reason: sent.reason,
        });
        if (!released.ok || !released.data) {
          await logHealthEvent(
            admin,
            new AppError("CRM_MAIL_FAILED", {
              detail: {
                stage: "held-mail-release",
                messageId: row.id,
                reason: released.ok ? "claim_not_released" : released.error.message,
              },
            }),
            { tenantId: context.tenantId, module: "mail" },
          );
        }
        return {
          ok: false,
          status: "failed",
          message: heldRetryFailureText(sent.reason, sent.message ?? null),
        };
      }

      const marked = await markHeldMailSent(admin, {
        tenantId: context.tenantId,
        messageId: row.id,
        sentBy: context.userId,
      });
      if (!marked.ok) {
        await logHealthEvent(
          admin,
          new AppError("CRM_MAIL_FAILED", {
            detail: {
              stage: "held-mail-sent-record",
              messageId: row.id,
              reason: marked.error.message,
            },
          }),
          { tenantId: context.tenantId, module: "mail" },
        );
      }
      revalidatePath("/held-mail");
      return { ok: true, status: "sent", message: "The message was sent." };
    },
  );

  if (!guarded.ok) {
    return {
      ok: false,
      status: "failed",
      message: "Too many requests. Wait a moment, then try again.",
    };
  }
  return guarded.value;
}

/**
 * Delete one held message without sending it. The row remains for its audit
 * history, and a second press changes nothing.
 */
export async function closeHeldMailAction(messageId: string): Promise<HeldMailActionResult> {
  const context = await actionContext();
  if (!context.ok) return denied(context.message);

  const parsed = idSchema.safeParse(messageId);
  if (!parsed.success) {
    return { ok: false, status: "failed", message: "Choose a held message to delete." };
  }
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, status: "failed", message: "The app is not configured. Contact pr-axis." };

  const guarded = await guardAction(
    {
      scope: "held-mail-delete",
      key: context.userId,
      limit: 20,
      windowMs: 60_000,
      maxBytes: 1024,
      payload: { messageId: parsed.data },
      timeoutMs: 20_000,
    },
    async (): Promise<HeldMailActionResult> => {
      const closed = await closeHeldMailRow(admin, {
        tenantId: context.tenantId,
        messageId: parsed.data,
        closedBy: context.userId,
      });
      if (!closed.ok) {
        const message = await failAction(
          closed.error,
          { tenantId: context.tenantId, module: "mail" },
          "The message was not deleted. Reload the page and try again.",
        );
        return { ok: false, status: "failed", message };
      }

      switch (closed.data) {
        case "deleted":
          revalidatePath("/held-mail");
          return { ok: true, status: "deleted", message: "The message was deleted." };
        case "already_deleted":
          revalidatePath("/held-mail");
          return { ok: false, status: "already_deleted", message: HELD_COPY.alreadyDeleted };
        case "already_gone":
          revalidatePath("/held-mail");
          return { ok: false, status: "already_gone", message: HELD_COPY.alreadyGone };
        case "sending":
          revalidatePath("/held-mail");
          return { ok: false, status: "sending", message: HELD_COPY.deleteWhileSending };
        case "unchanged":
          return { ok: false, status: "missing", message: "This message could not be found." };
        default:
          return { ok: false, status: "missing", message: "This message could not be found." };
      }
    },
  );

  if (!guarded.ok) {
    return {
      ok: false,
      status: "failed",
      message: "Too many requests. Wait a moment, then try again.",
    };
  }
  return guarded.value;
}

/**
 * Read one held-origin message body as text. The session's own tenant is the
 * only scope; a staff admin cannot open a client's body through this action.
 */
export async function openHeldMailAction(messageId: string): Promise<HeldMailBodyResult> {
  const session = await getClientSession();
  if (!session.ok) {
    return { ok: false, message: "Your session ended. Sign in and try again." };
  }
  if (!isClientRole(session.data.role) || !can(session.data.role, "contacts.write")) {
    return { ok: false, message: "You do not have permission to open this message." };
  }
  const parsed = idSchema.safeParse(messageId);
  if (!parsed.success) {
    return { ok: false, message: "Choose a message to read." };
  }
  const admin = getAdminSupabase();
  if (!admin) {
    return { ok: false, message: "The app is not configured. Contact pr-axis." };
  }

  const guarded = await guardAction(
    {
      scope: "held-mail-open",
      key: session.data.userId,
      limit: 20,
      windowMs: 60_000,
      maxBytes: 1024,
      payload: { messageId: parsed.data },
      timeoutMs: 20_000,
    },
    async (): Promise<HeldMailBodyResult> => {
      const found = await getHeldMailBody(admin, {
        tenantId: session.data.tenant.id,
        messageId: parsed.data,
      });
      if (!found.ok) {
        return {
          ok: false,
          message: await failAction(
            found.error,
            { tenantId: session.data.tenant.id, module: "mail" },
            "The message could not be opened. Try again.",
          ),
        };
      }
      if (!found.data) {
        return { ok: false, message: "This message could not be found." };
      }
      return { ok: true, mail: found.data };
    },
  );
  if (!guarded.ok) {
    return {
      ok: false,
      message: "Too many requests. Wait a moment, then try again.",
    };
  }
  return guarded.value;
}
