"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getClientSession } from "@/lib/auth/session";
import { zonedTimeToUtc } from "@/lib/booking";
import { setAppointmentStatus } from "@/lib/db/appointments";
import { query } from "@/lib/db/result";
import { recordAudit } from "@/lib/db/audit";
import { AppError, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import {
  REPEAT_COUNT_ERROR,
  REPEAT_DEFAULT,
  REPEAT_MAX,
  REPEAT_MIN,
  repeatDates,
  repeatWeeksFrom,
  visitMomentWords,
  visitSlotTakenWords,
} from "@/lib/visit-repeat";
import {
  triggerAppointmentCancelled,
  triggerAppointmentConfirmed,
  triggerJobDone,
  triggerNoShow,
} from "@/lib/n8n/triggers";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

const VISIT_INPUT = z.object({
  id: z.uuid().nullish(),
  contactId: z.uuid(),
  serviceId: z.uuid().nullish(),
  /** The wall clock the form shows, in the business time zone. */
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  staffUserId: z.uuid().nullish(),
  repeatWeeks: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(4)]).optional(),
  count: z.number().optional(),
});

/**
 * One press saves the whole visit: the customer, the service, the time and the
 * person who serves it. The name is written by the database from the person's
 * profile, so the form cannot put a different name on the row.
 */
export async function saveVisitAction(input: {
  id?: string | null;
  contactId: string;
  serviceId?: string | null;
  startsAt: string;
  staffUserId?: string | null;
  repeatWeeks?: number;
  count?: number;
}): Promise<{ error: string | null; appointmentId?: string; created?: number }> {
  const parsed = VISIT_INPUT.safeParse(input);
  if (!parsed.success) return { error: "Check the visit fields, then try again." };
  const values = parsed.data;
  const [date = "", time = ""] = values.startsAt.split("T");
  if (!z.iso.date().safeParse(date).success) {
    return { error: "Choose a real date for the visit." };
  }
  const repeatWeeks = values.id ? 0 : repeatWeeksFrom(values.repeatWeeks ?? 0);
  let count = 1;
  if (repeatWeeks > 0) {
    count = values.count ?? REPEAT_DEFAULT;
    if (!Number.isInteger(count) || count < REPEAT_MIN || count > REPEAT_MAX) {
      return { error: REPEAT_COUNT_ERROR };
    }
  }

  let tenantId: string | null = null;
  let zone = "UTC";
  let visitCount = count;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    zone = session.data.tenant.timezone ?? "Asia/Manila";
    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const contact = await query<{ id: string; name: string } | null>(() =>
      supabase
        .from("contacts")
        .select("id, name")
        .eq("tenant_id", tenantId)
        .eq("id", values.contactId)
        .is("deleted_at", null)
        .maybeSingle(),
    );
    if (!contact.ok) throw contact.error;
    if (!contact.data) return { error: "Choose a customer from your list." };

    let service: { id: string; name: string; length_minutes: number } | null = null;
    if (values.serviceId) {
      const found = await query<{ id: string; name: string; length_minutes: number } | null>(() =>
        supabase
          .from("services")
          .select("id, name, length_minutes")
          .eq("tenant_id", tenantId)
          .eq("id", values.serviceId)
          .eq("is_active", true)
          .maybeSingle(),
      );
      if (!found.ok) throw found.error;
      if (!found.data) return { error: "That service is no longer offered. Choose another one." };
      service = found.data;
    }

    let existing: { id: string; title: string; contact_id: string } | null = null;
    if (values.id) {
      const found = await query<{ id: string; title: string; contact_id: string } | null>(() =>
        supabase
          .from("appointments")
          .select("id, title, contact_id")
          .eq("tenant_id", tenantId)
          .eq("id", values.id)
          .is("deleted_at", null)
          .maybeSingle(),
      );
      if (!found.ok) throw found.error;
      if (!found.data) return { error: "That visit was not found. Reload the calendar." };
      existing = found.data;
    }

    const start = zonedTimeToUtc(date, time, zone);
    if (Number.isNaN(start.getTime())) return { error: "Choose a real date and time for the visit." };
    const minutes = service?.length_minutes ?? session.data.tenant.booking_slot_minutes ?? 30;
    const end = new Date(start.getTime() + Math.max(1, minutes) * 60_000);
    const title = service?.name ?? existing?.title ?? `Visit: ${contact.data.name}`;
    let appointmentId: string | undefined;

    if (existing) {
      const clash = await query<Array<{ id: string }>>(() =>
        supabase
          .from("appointments")
          .select("id")
          .eq("tenant_id", tenantId)
          .eq("contact_id", values.contactId)
          .eq("starts_at", start.toISOString())
          .neq("id", existing.id)
          .eq("is_test", false)
          .is("deleted_at", null)
          .neq("status", "cancelled")
          .limit(1),
      );
      if (!clash.ok) throw clash.error;
      if (clash.data.length > 0) {
        return { error: visitSlotTakenWords(visitMomentWords(start.toISOString(), zone)) };
      }

      const saved = await query<{ id: string }>(() =>
        supabase
          .from("appointments")
          .update({
            contact_id: values.contactId,
            title,
            starts_at: start.toISOString(),
            ends_at: end.toISOString(),
            service_id: service?.id ?? null,
            staff_user_id: values.staffUserId ?? null,
            // The trigger replaces this with the person's name when one is set.
            // A null here is the form's Nobody yet, so the old name is cleared.
            staff_name: null,
          })
          .eq("tenant_id", tenantId)
          .eq("id", existing.id)
          .is("deleted_at", null)
          .select("id")
          .maybeSingle(),
      );
      if (!saved.ok) throw saved.error;
      if (!saved.data) return { error: "That visit was not found. Reload the calendar." };
      appointmentId = saved.data.id;
    } else {
      const dates = repeatWeeks > 0 ? repeatDates(date, repeatWeeks, count) : [date];
      const starts = dates.map((day) => zonedTimeToUtc(day, time, zone));
      if (starts.some((value) => Number.isNaN(value.getTime()))) {
        return { error: "Choose a real date and time for the visit." };
      }
      const startsIso = starts.map((value) => value.toISOString());
      const endsIso = starts.map((value) =>
        new Date(value.getTime() + Math.max(1, minutes) * 60_000).toISOString(),
      );
      const saved = await query<string[]>(() =>
        supabase.rpc("save_visits", {
          p_tenant_id: tenantId,
          p_contact_id: values.contactId,
          p_service_id: service?.id ?? null,
          p_title: title,
          p_starts_at: startsIso,
          p_ends_at: endsIso,
          p_staff_user_id: values.staffUserId ?? null,
        }),
      );
      if (!saved.ok) throw saved.error;
      appointmentId = saved.data?.[0];
      if (!appointmentId) return { error: "The visit was not saved. Try again." };
    }

    revalidatePath("/calendar");
    revalidatePath("/booking");
    revalidatePath(`/contacts/${values.contactId}`);
    if (existing && existing.contact_id !== values.contactId) {
      revalidatePath(`/contacts/${existing.contact_id}`);
    }
    return { error: null, appointmentId, created: visitCount };
  } catch (cause) {
    const error = toAppError(cause, "CRM_APPOINTMENT_UPDATE_FAILED");
    const thrown = String(error.detail.thrown ?? "");
    const slot = /CRM_VISIT_SLOT_TAKEN:([^\s"]+)/.exec(thrown);
    if (slot?.[1]) return { error: visitSlotTakenWords(visitMomentWords(slot[1], zone)) };
    if (thrown.includes("CRM_STAFF_NOT_AVAILABLE") || thrown.includes("appointments_staff_member_fkey")) {
      return { error: "That person cannot serve a visit for this business. Choose another person." };
    }
    if (thrown.includes("appointments_tenant_slot_unique")) {
      return { error: "Another visit already holds that time. Choose another time." };
    }
    return {
      error: await failAction(
        error,
        { tenantId, module: "appointment" },
        visitCount > 1
          ? "The visits were not saved. Check the fields, then try again."
          : "The visit was not saved. Check the fields, then try again.",
      ),
    };
  }
}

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
    if (!result.ok) throw result.error;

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

    // The customer's own link writes this row too, with the role `customer`.
    // A failed audit row is logged and never reports a cancel that did happen
    // as a failure.
    if (status === "cancelled") {
      await recordAudit({
        tenantId: appointment.tenant_id,
        actorId: session.data.userId,
        actorRole: session.data.role,
        action: "appointment.cancelled",
        targetType: "appointment",
        targetId: appointment.id,
        detail: { by: "staff" },
        module: "calendar",
      });
    }

    revalidatePath("/calendar");
    revalidatePath("/dashboard");
    return { error: null };
  } catch (cause) {
    const error = toAppError(cause, "CRM_APPOINTMENT_UPDATE_FAILED");
    return { error: await failAction(error, { tenantId, module: "calendar" }) };
  }
}
