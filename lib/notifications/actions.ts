"use server";

import { z } from "zod";
import { getAdminSession, getClientSession } from "@/lib/auth/session";
import { saveNotificationState } from "@/lib/db/notification-state";
import { describeError } from "@/lib/errors";
import { getServerSupabase } from "@/lib/supabase/server";

const stateSchema = z.object({
  scope: z.enum(["client", "admin"]),
  itemId: z.string().min(1).max(160),
  read: z.boolean(),
  status: z.enum(["open", "snoozed", "done", "archived"]),
});

export type NotificationStateOutcome = { ok: boolean; error: string | null };

/**
 * One save path for both inboxes. The scope chooses which session is trusted,
 * so neither face can write a row for another tenant or another admin.
 */
export async function setNotificationStateAction(raw: unknown): Promise<NotificationStateOutcome> {
  const parsed = stateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "The notification state was not saved. Reload the page and try again.",
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return { ok: false, error: "The notification state was not saved. The app is not configured." };
  }

  const isAdmin = parsed.data.scope === "admin";
  let userId: string;
  let tenantId: string | null = null;

  if (isAdmin) {
    const session = await getAdminSession();
    if (!session.ok) {
      return {
        ok: false,
        error: `The notification state was not saved. ${describeError(session.error)}`,
      };
    }
    userId = session.data.userId;
  } else {
    const session = await getClientSession();
    if (!session.ok) {
      return {
        ok: false,
        error:
          "The notification state was not saved. Try again. If it keeps happening, contact pr-axis.",
      };
    }
    userId = session.data.userId;
    tenantId = session.data.tenant.id;
  }

  const saved = await saveNotificationState(supabase, {
    userId,
    tenantId,
    itemId: parsed.data.itemId,
    read: parsed.data.read,
    status: parsed.data.status,
  });

  if (!saved.ok) {
    return {
      ok: false,
      error: isAdmin
        ? `The notification state was not saved. ${describeError(saved.error)}`
        : "The notification state was not saved. Try again. If it keeps happening, contact pr-axis.",
    };
  }

  return { ok: true, error: null };
}
