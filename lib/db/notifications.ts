import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { platformChannelAvailability, sendPlatformMessage, type PlatformChannel } from "@/lib/providers/platform";
import { query, type Result } from "./result";

export const NOTIFICATION_TYPES = [
  "client_submitted",
  "workflow_failed",
  "tenant_health_down",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export const NOTIFICATION_CHANNELS: readonly PlatformChannel[] = ["email", "sms", "whatsapp"];

export type NotificationPreferences = Record<NotificationType, PlatformChannel[]>;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  client_submitted: ["email"],
  workflow_failed: ["email"],
  tenant_health_down: ["email"],
};

type AdminProfileRow = {
  id: string;
  email: string;
  phone: string | null;
  notification_preferences: NotificationPreferences | null;
};

function preferencesFor(row: AdminProfileRow): NotificationPreferences {
  const stored = row.notification_preferences;
  if (!stored) return DEFAULT_NOTIFICATION_PREFERENCES;
  const merged = { ...DEFAULT_NOTIFICATION_PREFERENCES };
  for (const type of NOTIFICATION_TYPES) {
    const channels = stored[type];
    if (Array.isArray(channels)) {
      merged[type] = channels.filter((channel): channel is PlatformChannel =>
        NOTIFICATION_CHANNELS.includes(channel),
      );
    }
  }
  return merged;
}

/** Every praxis_admin, with the channels each one chose for each type. */
export async function listAdminNotificationPreferences(
  admin: SupabaseClient,
): Promise<Result<Array<{ id: string; email: string; phone: string | null; preferences: NotificationPreferences }>>> {
  const rows = await query<AdminProfileRow[]>(() =>
    admin
      .from("profiles")
      .select("id, email, phone, notification_preferences")
      .eq("role", "praxis_admin")
      .returns<AdminProfileRow[]>(),
  );
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.map((row) => ({
      id: row.id,
      email: row.email,
      phone: row.phone,
      preferences: preferencesFor(row),
    })),
  };
}

export async function getAdminNotificationPreferences(
  supabase: SupabaseClient,
  userId: string,
): Promise<Result<NotificationPreferences>> {
  const row = await query<AdminProfileRow | null>(() =>
    supabase
      .from("profiles")
      .select("id, email, phone, notification_preferences")
      .eq("id", userId)
      .maybeSingle<AdminProfileRow>(),
  );
  if (!row.ok) return row;
  return { ok: true, data: row.data ? preferencesFor(row.data) : DEFAULT_NOTIFICATION_PREFERENCES };
}

export async function setAdminNotificationPreferences(
  supabase: SupabaseClient,
  userId: string,
  preferences: NotificationPreferences,
  phone: string | null,
): Promise<Result<null>> {
  const params = await query<{ id: string } | null>(() =>
    supabase
      .from("profiles")
      .update({ notification_preferences: preferences, phone })
      .eq("id", userId)
      .select("id")
      .maybeSingle<{ id: string }>(),
  );
  if (!params.ok) return params;
  if (!params.data) {
    throw new AppError("CRM_UNAUTHORIZED", {
      detail: { reason: "The profile row was not updated. An admin may only write their own preferences." },
    });
  }
  return { ok: true, data: null };
}

export type AdminNotification = {
  type: NotificationType;
  subject: string;
  body: string;
  tenantId?: string | null;
};

/**
 * Send one admin notification on the channels each admin ticked, and on no
 * other channel. A channel that is not configured or that fails does not stop
 * the others: the caller is a client-facing action such as approving a tenant,
 * and a mail problem must not roll that back.
 */
export async function sendAdminNotification(
  admin: SupabaseClient,
  notification: AdminNotification,
): Promise<{ sent: number; failures: Array<{ admin: string; channel: PlatformChannel; error: string }> }> {
  const admins = await listAdminNotificationPreferences(admin);
  if (!admins.ok) {
    return { sent: 0, failures: [{ admin: "all", channel: "email", error: admins.error.message }] };
  }

  const available = await platformChannelAvailability();
  const failures: Array<{ admin: string; channel: PlatformChannel; error: string }> = [];
  let sent = 0;

  for (const adminProfile of admins.data) {
    for (const channel of adminProfile.preferences[notification.type]) {
      if (!available[channel]) continue;
      const to = channel === "email" ? adminProfile.email : adminProfile.phone;
      if (!to) continue;
      try {
        await sendPlatformMessage({
          channel,
          to,
          subject: notification.subject,
          body: notification.body,
        });
        sent += 1;
      } catch (cause) {
        failures.push({
          admin: adminProfile.id,
          channel,
          error: cause instanceof Error ? cause.message : String(cause),
        });
      }
    }
  }

  return { sent, failures };
}
