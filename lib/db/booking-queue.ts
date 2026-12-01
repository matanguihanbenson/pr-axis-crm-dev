import "server-only";

import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";

export type BookingQueueStatus = "none" | "inside" | "waiting" | "full" | "gone";

export type BookingQueueState = {
  status: BookingQueueStatus;
  position: number;
  inside: number;
};

const EMPTY: BookingQueueState = {
  status: "none",
  position: 0,
  inside: 0,
};

function toState(value: unknown): BookingQueueState {
  if (typeof value !== "object" || value === null) return EMPTY;
  const row = value as Record<string, unknown>;
  const status = row.status;
  if (
    status !== "none" &&
    status !== "inside" &&
    status !== "waiting" &&
    status !== "full" &&
    status !== "gone"
  ) {
    return EMPTY;
  }
  return {
    status,
    position: typeof row.position === "number" ? row.position : 0,
    inside: typeof row.inside === "number" ? row.inside : 0,
  };
}

async function callQueue(
  fn: "booking_queue_enter" | "booking_queue_status" | "booking_queue_leave",
  tenantId: string,
  date: string,
  hour: number,
  token: string,
): Promise<Result<BookingQueueState>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const args = {
    p_tenant_id: tenantId,
    p_booking_date: date,
    p_slot_hour: hour,
    p_visitor_token: token,
  };
  const result = await query<unknown>(
    () => admin.rpc(fn, args),
    "CRM_BOOKING_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: toState(result.data) };
}

export function enterBookingQueue(
  tenantId: string,
  date: string,
  hour: number,
  token: string,
): Promise<Result<BookingQueueState>> {
  return callQueue("booking_queue_enter", tenantId, date, hour, token);
}

export function readBookingQueueState(
  tenantId: string,
  date: string,
  hour: number,
  token: string,
): Promise<Result<BookingQueueState>> {
  return callQueue("booking_queue_status", tenantId, date, hour, token);
}

export function leaveBookingQueue(
  tenantId: string,
  date: string,
  hour: number,
  token: string,
): Promise<Result<BookingQueueState>> {
  return callQueue("booking_queue_leave", tenantId, date, hour, token);
}
