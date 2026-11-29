"use server";

import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { setAppointmentStatus } from "@/lib/db/appointments";
import { AppError, toAppError, userMessage } from "@/lib/errors";
import { logActionFailure } from "@/lib/errors/log";
import {
  triggerAppointmentCancelled,
  triggerAppointmentConfirmed,
  triggerJobDone,
  triggerNoShow,
} from "@/lib/n8n/triggers";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

const ALLOWED = ["confirmed", "completed", "no_show", "cancelled"] as const;
type AllowedStatus = (typeof ALLOWED)[number];

export async function setAppointmentStatusAction(input: {
  appointmentId: string;
  status: string;
}): Promise<{ error: string | null }> {
  const appointmentId = input.appointmentId;
  const status = input.status as AllowedStatus;

  if (!appointmentId || !ALLOWED.includes(status)) {
    return { error: "The appointment was not identified. Reload the page and try again." };
  }

  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const result = await setAppointmentStatus(supabase, tenantId, appointmentId, status);
    if (!result.ok) {
      await logActionFailure(result.error, { tenantId, module: "calendar" });
      return { error: userMessage(result.error.code) };
    }

    // The status is already saved, so the trigger never decides the result.
    const appointment = result.data;
    if (!appointment.is_test) {
      const admin = getAdminSupabase();
      if (admin) {
        const actor = { contactId: appointment.contact_id, appointmentId: appointment.id };
        if (status === "confirmed") {
          await triggerAppointmentConfirmed(
            admin,
            appointment.tenant_id,
            actor.contactId,
            actor.appointmentId,
          );
        } else if (status === "cancelled") {
          await triggerAppointmentCancelled(
            admin,
            appointment.tenant_id,
            actor.contactId,
            actor.appointmentId,
          );
        } else if (status === "no_show") {
          await triggerNoShow(
            admin,
            appointment.tenant_id,
            actor.contactId,
            actor.appointmentId,
          );
        } else if (status === "completed") {
          await triggerJobDone(
            admin,
            appointment.tenant_id,
            actor.contactId,
            actor.appointmentId,
          );
        }
      }
    }

    revalidatePath("/calendar");
    revalidatePath("/dashboard");
    return { error: null };
  } catch (cause) {
    const error = toAppError(cause, "CRM_APPOINTMENT_UPDATE_FAILED");
    await logActionFailure(error, { tenantId, module: "calendar" });
    return { error: userMessage(error.code) };
  }
}
