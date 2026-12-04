"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { bookingSettingsFrom } from "@/lib/booking";
import { bookingSettingsInputFrom, parseBookingSettings } from "@/lib/booking-settings";
import { saveBookingCapacity } from "@/lib/db/booking-settings";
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

    const saved = await saveBookingCapacity(
      admin,
      tenantId,
      bookingSettingsFrom(session.data.tenant),
      parsed.values,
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
