import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { BookingAvailabilitySettings, BookingSettings } from "@/lib/booking";
import { recordAuditOrThrow } from "./audit";
import { query, type Result } from "./result";

type Actor = { actorId: string; actorRole: string };

/**
 * The admin save and the Owner save write the same capacity columns, the same
 * meeting methods and one audit row. The caller keeps its own auth gate, tenant
 * lookup and copy.
 */
export async function saveBookingCapacity(
  supabase: SupabaseClient,
  tenantId: string,
  before: BookingSettings,
  after: BookingSettings,
  actor: Actor,
  source: "admin" | "client",
): Promise<Result<null>> {
  const saved = await query<null>(async () => {
    const { error } = await supabase
      .from("tenants")
      .update({
        booking_slot_minutes: after.slotMinutes,
        booking_max_per_hour: after.maxPerHour,
        booking_max_per_day: after.maxPerDay,
        booking_window_start: after.windowStart,
        booking_window_end: after.windowEnd,
        booking_meeting_methods: after.meetingMethods,
        booking_intro: after.intro,
        updated_at: new Date().toISOString(),
      })
      .eq("id", tenantId);
    return { data: null, error };
  }, "CRM_SETTINGS_SAVE_FAILED");
  if (!saved.ok) return saved;

  await recordAuditOrThrow({
    tenantId,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "tenant.booking_capacity_updated",
    targetType: "tenant",
    targetId: tenantId,
    detail: { before, after, source },
  });

  return { ok: true, data: null };
}

export async function saveBookingAvailability(
  supabase: SupabaseClient,
  tenantId: string,
  before: BookingAvailabilitySettings & { slotMinutes: number },
  after: BookingAvailabilitySettings & { slotMinutes: number },
  actor: Actor,
): Promise<Result<null>> {
  const saved = await query<null>(async () => {
    const { error } = await supabase
      .from("tenants")
      .update({
        booking_slot_minutes: after.slotMinutes,
        booking_availability: after.availability,
        booking_buffer_minutes: after.bufferMinutes,
        booking_min_notice_minutes: after.minNoticeMinutes,
        booking_days_off: after.daysOff,
        updated_at: new Date().toISOString(),
      })
      .eq("id", tenantId);
    return { data: null, error };
  }, "CRM_SETTINGS_SAVE_FAILED");
  if (!saved.ok) return saved;

  await recordAuditOrThrow({
    tenantId,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "tenant.booking_availability_updated",
    targetType: "tenant",
    targetId: tenantId,
    detail: { before, after, source: "client" },
  });

  return { ok: true, data: null };
}
