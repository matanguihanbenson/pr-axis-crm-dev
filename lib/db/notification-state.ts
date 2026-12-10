import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { NotificationItem, NotificationStatus } from "@/lib/notifications";
import { AppError } from "@/lib/errors";
import { fail, query, readOrNull, type Result } from "./result";

export type NotificationState = {
  read: boolean;
  status: NotificationStatus;
};

/**
 * The signed-in user's state for every inbox row they touched. A missing row
 * means unread and open, which is how every feed row starts.
 */
export async function getNotificationStates(
  supabase: SupabaseClient,
  userId: string,
): Promise<Map<string, NotificationState>> {
  const rows = await readOrNull<Array<{ item_id: string; status: NotificationStatus; read_at: string | null }>>(
    "notification state read failed",
    () =>
      supabase
        .from("notification_reads")
        .select("item_id, status, read_at")
        .eq("user_id", userId),
  );

  return new Map(
    (rows?.data ?? []).map((row) => [row.item_id, { read: row.read_at !== null, status: row.status }]),
  );
}

/** Applies the stored state so a reload shows the same read and status marks. */
export function applyNotificationStates(
  items: NotificationItem[],
  states: Map<string, NotificationState>,
): NotificationItem[] {
  return items.map((item) => {
    const state = states.get(item.id);
    if (!state) return item;
    return { ...item, unread: !state.read, status: state.status };
  });
}

/**
 * One row per user and item, rewritten whole, so a read mark and a status
 * change can never half-apply.
 */
export async function saveNotificationState(
  supabase: SupabaseClient,
  input: {
    userId: string;
    tenantId: string | null;
    itemId: string;
    read: boolean;
    status: NotificationStatus;
  },
): Promise<Result<null>> {
  const saved = await query<Array<{ item_id: string }>>(() =>
    supabase
      .from("notification_reads")
      .upsert(
        {
          user_id: input.userId,
          tenant_id: input.tenantId,
          item_id: input.itemId,
          status: input.status,
          read_at: input.read ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,item_id" },
      )
      .select("item_id"),
  );

  if (!saved.ok) return saved;
  if (saved.data.length === 0) {
    return fail(
      new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "The upsert returned no row, so RLS refused it.", itemId: input.itemId },
      }),
    );
  }

  return { ok: true, data: null };
}
