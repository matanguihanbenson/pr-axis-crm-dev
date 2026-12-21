import type { SupabaseClient } from "@supabase/supabase-js";
import { upcomingAppointments } from "@/features/appointment/schedule";
import { monthRange, shiftMonth } from "@/lib/utils/calendar-week";
import type { CalendarMonthData } from "@/lib/calendar-month";
import { listAppointments } from "./appointments";
import { listContactNames } from "./contacts";
import type { Result } from "./result";

export const CALENDAR_UPCOMING_LIMIT = 5;

/**
 * One month for the client calendar: that month's visits, the customer names
 * on them, and the next few bookings from today. Every read is held to the
 * session tenant, and the contact read only asks for the people on these rows.
 */
export async function getCalendarMonthData(
  supabase: SupabaseClient,
  tenantId: string,
  month: string,
  today: string,
): Promise<Result<CalendarMonthData>> {
  const range = monthRange(month);
  const current = await listAppointments(supabase, tenantId, { from: range.from, to: range.to });
  if (!current.ok) return current;

  let pool = current.data;
  if (upcomingAppointments(pool, today, CALENDAR_UPCOMING_LIMIT).length < CALENDAR_UPCOMING_LIMIT) {
    const next = monthRange(shiftMonth(month, 1));
    const extra = await listAppointments(supabase, tenantId, { from: next.from, to: next.to });
    if (!extra.ok) return extra;
    pool = [...pool, ...extra.data];
  }

  const contactIds = [
    ...new Set(pool.map((row) => row.contact_id).filter((id): id is string => Boolean(id))),
  ];
  const namesResult = await listContactNames(supabase, tenantId, contactIds);
  if (!namesResult.ok) return namesResult;
  const names = Object.fromEntries(namesResult.data.map((row) => [row.id, row.name]));

  return {
    ok: true,
    data: {
      month,
      appointments: current.data,
      names,
      upcoming: upcomingAppointments(pool, today, CALENDAR_UPCOMING_LIMIT),
    },
  };
}
