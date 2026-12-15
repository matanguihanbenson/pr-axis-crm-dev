"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";
import { defaultBrandColor } from "@/lib/themes";
import { firstIssue, tenantSettingsSchema } from "@/lib/utils/validation";
import type { SettingsState } from "@/lib/forms/states";

export async function updateSettingsAction(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot change settings" } });
    }

    const workWord = formData.get("workWord");
    const parsed = tenantSettingsSchema.safeParse({
      businessName: formData.get("businessName"),
      contactName: formData.get("contactName") ?? "",
      contactEmail: formData.get("contactEmail") ?? "",
      contactPhone: formData.get("contactPhone") ?? "",
      notifyEmail: formData.get("notifyEmail") ?? "",
      notifyPhone: formData.get("notifyPhone") ?? "",
      bookingLink: formData.get("bookingLink") ?? "",
      reviewLink: formData.get("reviewLink") ?? "",
      brandColor: formData.get("brandColor") ?? defaultBrandColor,
      ...(workWord ? { workWord } : {}),
    });

    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        fields[key] ??= issue.message;
      }
      return { error: firstIssue(parsed.error), notice: null, fields };
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const { error } = await supabase.rpc("update_tenant_settings", {
      p_tenant_id: session.data.tenant.id,
      p_business_name: parsed.data.businessName,
      p_contact_name: parsed.data.contactName ?? "",
      p_contact_email: parsed.data.contactEmail,
      p_contact_phone: parsed.data.contactPhone,
      p_notify_email: parsed.data.notifyEmail,
      p_notify_phone: parsed.data.notifyPhone,
      p_booking_link: parsed.data.bookingLink,
      p_review_link: parsed.data.reviewLink ?? "",
      p_brand_color: parsed.data.brandColor,
      p_work_word: parsed.data.workWord ?? null,
    });

    if (error) {
      throw new AppError("CRM_SETTINGS_SAVE_FAILED", { detail: databaseErrorDetail(error) });
    }

    revalidatePath("/settings");
    revalidatePath("/dashboard");
    revalidatePath("/calendar");
    return { error: null, notice: "Your settings are saved.", fields: {} };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    return {
      error: await failAction(
        error,
        { tenantId, module: "settings" },
        "Your settings could not be saved. Check the fields, then try again.",
      ),
      notice: null,
      fields: {},
    };
  }
}
