"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { bookingSettingsFrom, bookingSlotSettingsFrom } from "@/lib/booking";
import {
  bookingSettingsInputFrom,
  meetingMethodsInputFrom,
  parseBookingAvailability,
  parseBookingIntro,
  parseBookingSettings,
  parseMeetingMethods,
  resolveSavedAvailability,
  type BookingAvailabilityFormInput,
} from "@/lib/booking-settings";
import { BOOKING_HOURS_SAVED } from "@/lib/booking-link";
import { saveBookingAvailability, saveBookingCapacity } from "@/lib/db/booking-settings";
import { saveBookingLinkActive } from "@/lib/db/booking-link";
import { AppError, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import type { SettingsState } from "@/lib/forms/states";
import { getAdminSupabase } from "@/lib/supabase/admin";

export async function saveBookingSettingsAction(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  let tenantId: string | null = null;

  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Role cannot change booking settings" },
      });
    }

    // Clients have no update grant on tenants, so the write runs server-side
    // with the session's tenant. The role check above is the permission gate.
    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const parsed = parseBookingSettings(
      bookingSettingsInputFrom(formData),
      session.data.tenant.business_hours,
    );
    if (!parsed.ok) return { error: parsed.error, notice: null, fields: parsed.fields };

    const methods = parseMeetingMethods(
      meetingMethodsInputFrom(formData),
      session.data.tenant.business_address,
    );
    if (!methods.ok) return { error: methods.error, notice: null, fields: methods.fields };

    const intro = parseBookingIntro(String(formData.get("bookingIntro") ?? ""));
    if (!intro.ok) return { error: intro.error, notice: null, fields: intro.fields };

    const saved = await saveBookingCapacity(
      admin,
      tenantId,
      bookingSettingsFrom(session.data.tenant),
      { ...parsed.values, meetingMethods: methods.values, intro: intro.value },
      { actorId: session.data.userId, actorRole: session.data.role },
      "client",
    );
    if (!saved.ok) throw saved.error;

    revalidatePath("/booking");
    return { error: null, notice: "Your settings are saved.", fields: {} };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    return {
      error: await failAction(
        error,
        { tenantId, module: "booking_page" },
        "Your booking settings could not be saved. Check the fields, then try again.",
      ),
      notice: null,
      fields: {},
    };
  }
}

export async function saveBookingAvailabilityAction(
  input: BookingAvailabilityFormInput,
): Promise<SettingsState> {
  let tenantId: string | null = null;

  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Role cannot change booking availability" },
      });
    }

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const parsed = parseBookingAvailability(input);
    if (!parsed.ok) return { error: parsed.error, notice: null, fields: parsed.fields };

    const current = bookingSlotSettingsFrom(session.data.tenant);
    const availability = resolveSavedAvailability({
      current: current.availability,
      saved: parsed.values.availability,
      businessHours: session.data.tenant.business_hours,
      weekdaysChanged: input.weekdaysChanged,
    });
    const saved = await saveBookingAvailability(
      admin,
      tenantId,
      {
        slotMinutes: current.slotMinutes,
        availability: current.availability,
        bufferMinutes: current.bufferMinutes,
        minNoticeMinutes: current.minNoticeMinutes,
        daysOff: current.daysOff,
      },
      { ...parsed.values, availability },
      { actorId: session.data.userId, actorRole: session.data.role },
    );
    if (!saved.ok) throw saved.error;

    revalidatePath("/booking");
    revalidatePath("/booking/[slug]", "page");
    revalidatePath("/visits");
    revalidatePath("/settings");
    return { error: null, notice: BOOKING_HOURS_SAVED, fields: {} };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    return {
      error: await failAction(
        error,
        { tenantId, module: "booking_page" },
        "Your hours could not be saved. Check the fields, then try again.",
      ),
      notice: null,
      fields: {},
    };
  }
}

export type BookingLinkToggleResult = {
  error: string | null;
  active: boolean | null;
  url: string | null;
};

export async function setBookingLinkActiveAction(
  active: boolean,
): Promise<BookingLinkToggleResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Role cannot change the booking link" },
      });
    }
    const saved = await saveBookingLinkActive(tenantId, active, {
      actorId: session.data.userId,
      actorRole: session.data.role,
    });
    if (!saved.ok) throw saved.error;

    revalidatePath("/booking");
    revalidatePath("/visits");
    revalidatePath("/settings");
    return { error: null, active: saved.data.active, url: saved.data.url };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    return {
      error: await failAction(
        error,
        { tenantId, module: "booking_page" },
        "The booking link could not be changed. Try again.",
      ),
      active: null,
      url: null,
    };
  }
}
