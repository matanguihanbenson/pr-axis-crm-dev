"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { bookingSettingsFrom } from "@/lib/booking";
import { bookingSettingsForAudit, parseBookingSettings } from "@/lib/booking-settings";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { getTenantById } from "@/lib/db/tenants";
import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";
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

    const tenant = await getTenantById(admin, tenantId);
    if (!tenant.ok) throw tenant.error;
    if (!tenant.data) throw new AppError("CRM_TENANT_NOT_FOUND");

    const parsed = parseBookingSettings(
      {
        slotMinutes: String(formData.get("slotMinutes") ?? "30"),
        maxPerHour: String(formData.get("maxPerHour") ?? ""),
        maxPerDay: String(formData.get("maxPerDay") ?? ""),
        windowStart: String(formData.get("windowStart") ?? ""),
        windowEnd: String(formData.get("windowEnd") ?? ""),
      },
      tenant.data.business_hours,
    );
    if (!parsed.ok) return { error: parsed.error, notice: null, fields: parsed.fields };
    const values = parsed.values;

    const { error } = await admin
      .from("tenants")
      .update({
        booking_slot_minutes: values.slotMinutes,
        booking_max_per_hour: values.maxPerHour,
        booking_max_per_day: values.maxPerDay,
        booking_window_start: values.windowStart,
        booking_window_end: values.windowEnd,
        updated_at: new Date().toISOString(),
      })
      .eq("id", tenantId);

    if (error) {
      throw new AppError("CRM_SETTINGS_SAVE_FAILED", { detail: databaseErrorDetail(error) });
    }

    await recordAuditOrThrow({
      tenantId,
      actorId: session.data.userId,
      actorRole: session.data.role,
      action: "tenant.booking_capacity_updated",
      targetType: "tenant",
      targetId: tenantId,
      detail: {
        before: bookingSettingsForAudit(bookingSettingsFrom(tenant.data)),
        after: bookingSettingsForAudit(values),
        source: "client",
      },
    });

    revalidatePath("/booking");
    revalidatePath("/calendar");
    revalidatePath("/settings");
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
