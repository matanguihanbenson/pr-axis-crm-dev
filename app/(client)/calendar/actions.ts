"use server";

import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { setAppointmentStatus } from "@/lib/db/appointments";
import { AppError } from "@/lib/errors";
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

  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const result = await setAppointmentStatus(
      supabase,
      session.data.tenant.id,
      appointmentId,
      status,
    );
    if (!result.ok) return { error: `${result.error.code}: ${result.error.message}` };

    revalidatePath("/calendar");
    revalidatePath("/dashboard");
    return { error: null };
  } catch (cause) {
    return {
      error:
        cause instanceof AppError
          ? `${cause.code}: ${cause.message}`
          : "The appointment was not updated.",
    };
  }
}
