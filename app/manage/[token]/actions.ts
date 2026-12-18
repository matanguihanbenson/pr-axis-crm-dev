"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { resolveClientIp } from "@/lib/auth/client-ip";
import { bookingSlotSettingsFrom, buildBookingDays, dateInZone } from "@/lib/booking";
import { cancelManagedBooking, moveManagedBooking, readManagedBooking } from "@/lib/db/appointment-manage";
import { getPublicBookingTenant, listBookingCounts } from "@/lib/db/booking";
import { guardAction } from "@/lib/http/action-guard";
import { getAdminSupabase } from "@/lib/supabase/admin";

const tokenField = z.string().trim().regex(/^[0-9a-f]{48}$/);

const ACTION_LIMIT = { maxBytes: 2 * 1024, timeoutMs: 20_000, limit: 10, windowMs: 60_000 } as const;

function back(token: string, result: string): never {
  redirect(`/manage/${token}?done=${result}`);
}

export async function cancelBookingAction(formData: FormData): Promise<void> {
  const token = tokenField.safeParse(String(formData.get("token") ?? ""));
  if (!token.success) redirect("/manage/invalid?done=unknown");

  const address = resolveClientIp(await headers());
  const guarded = await guardAction(
    { scope: "manage-cancel", key: `${address}:${token.data}`, payload: token.data, ...ACTION_LIMIT },
    async () => {
      const admin = getAdminSupabase();
      if (!admin) return { state: "failed" as const };
      const result = await cancelManagedBooking(admin, token.data);
      if (result.ok && result.booking) return { state: "cancelled" as const };
      if (result.ok) return { state: "closed" as const };
      return { state: result.reason === "failed" ? ("failed" as const) : ("closed" as const) };
    },
  );

  back(token.data, guarded.ok ? guarded.value.state : "busy");
}

export async function moveBookingAction(formData: FormData): Promise<void> {
  const token = tokenField.safeParse(String(formData.get("token") ?? ""));
  const start = z.string().datetime().safeParse(String(formData.get("start") ?? ""));
  if (!token.success) redirect("/manage/invalid?done=unknown");
  if (!start.success) back(token.data, "late");

  const address = resolveClientIp(await headers());
  const guarded = await guardAction(
    {
      scope: "manage-move",
      key: `${address}:${token.data}`,
      payload: { token: token.data, start: start.data },
      ...ACTION_LIMIT,
    },
    async () => {
      const admin = getAdminSupabase();
      if (!admin) return { state: "failed" as const };

      const booking = await readManagedBooking(admin, token.data);
      if (!booking.ok || !booking.data || booking.data.state !== "cancellable") {
        return { state: "closed" as const };
      }
      if (booking.data.isTest) return { state: "closed" as const };

      // The business must still be open and the chosen time must still be on the
      // page's own list, so a stale tab cannot move a booking to a hidden slot.
      const tenant = await getPublicBookingTenant(booking.data.slug);
      if (!tenant.ok || !tenant.data) return { state: "closed" as const };

      const settings = bookingSlotSettingsFrom(tenant.data);
      const timeZone = tenant.data.timezone || "UTC";
      const month = dateInZone(new Date(start.data), timeZone).slice(0, 7);
      const counts = await listBookingCounts(booking.data.tenantId, timeZone, month);
      if (!counts.ok) return { state: "failed" as const };

      const days = buildBookingDays(
        tenant.data.business_hours,
        timeZone,
        counts.data,
        settings,
        new Date(),
        month,
      );
      const offered = days.some((day) => day.slots.some((slot) => slot.start === start.data));
      if (!offered) return { state: "taken" as const };

      const endsAt = new Date(
        new Date(start.data).getTime() + settings.slotMinutes * 60_000,
      ).toISOString();

      const result = await moveManagedBooking(admin, token.data, start.data, endsAt);
      if (result.ok && result.booking) return { state: "moved" as const };
      if (result.ok) return { state: "closed" as const };
      if (result.reason === "taken") return { state: "taken" as const };
      return { state: result.reason === "failed" ? ("failed" as const) : ("closed" as const) };
    },
  );

  back(token.data, guarded.ok ? guarded.value.state : "busy");
}
