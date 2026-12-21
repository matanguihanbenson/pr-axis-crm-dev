"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { setAppointmentStatusAction } from "@/app/(client)/calendar/actions";
import { STATUS_TONE, statusLabel } from "@/features/appointment/schedule";
import type { Appointment } from "@/lib/db/types";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { workMethodDisplay } from "@/lib/visit-method";
import { toastFailed } from "@/lib/toast";

/** One booking as both the week grid and the day popover show it. */
export function AppointmentRow({
  appointment,
  name,
  timeZone,
  readOnly = false,
  editHref,
  onSaved,
}: {
  appointment: Appointment;
  name: string;
  timeZone?: string;
  readOnly?: boolean;
  /** The calendar form for this visit, or undefined where nothing may write. */
  editHref?: string;
  /** Updates a cached month from the saved row instead of reloading the page. */
  onSaved?: (appointment: Appointment) => void;
}) {
  const router = useRouter();
  const savedRef = useRef<Appointment | null>(null);
  const toast = useToast();
  const method = appointment.meeting_method ? workMethodDisplay(appointment.meeting_method) : null;
  const when = appointment.starts_at
    ? formatDateTime(appointment.starts_at, timeZone)
    : formatDate(`${appointment.booking_date}T12:00:00Z`, timeZone);

  const {
    value: status,
    isPending: pending,
    mutate,
  } = useOptimisticSave<Appointment["status"]>({
    value: appointment.status,
    loading: "Saving the booking…",
    action: async (next) => {
      if (next !== "completed" && next !== "no_show") {
        return { error: "The appointment was not identified. Reload the page and try again." };
      }
      const result = await setAppointmentStatusAction({
        appointmentId: appointment.id,
        status: next,
      });
      savedRef.current = result.error
        ? null
        : (result.appointment ?? { ...appointment, status: next });
      return { error: result.error, value: next };
    },
    onError: (error) => {
      toast.show(toastFailed("update the appointment", error));
    },
    onSuccess: (next) => {
      toast.success(
        next === "completed" ? "Appointment completed" : "Appointment marked no show",
        `${name} on ${when}.`,
      );
      const saved = savedRef.current ?? { ...appointment, status: next };
      savedRef.current = null;
      if (onSaved) {
        onSaved(saved);
        return;
      }
      router.refresh();
    },
  });

  return (
    <div className="rounded-control border border-hairline p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm text-ink">{name}</p>
          {appointment.starts_at ? (
            <p className="text-[0.6875rem] text-muted">
              {formatDateTime(appointment.starts_at, timeZone)}
            </p>
          ) : null}
          {method ? (
            <p className="text-[0.6875rem] text-muted">
              <span>{method.label}</span>
              {method.link ? (
                <>
                  {" · "}
                  <a
                    href={method.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-accent underline underline-offset-2"
                  >
                    Join call
                  </a>
                </>
              ) : null}
              {method.place ? <>{" · "}{method.place}</> : null}
            </p>
          ) : null}
          {appointment.staff_name ? (
            <p className="text-[0.6875rem] text-muted">Handled by {appointment.staff_name}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {appointment.is_test ? <Badge tone="warn">Test</Badge> : null}
          <Badge tone={STATUS_TONE[status]}>
            {statusLabel(status)}
          </Badge>
        </div>
      </div>
      {!readOnly && (status === "booked" || status === "confirmed") ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {editHref ? (
            <Button size="sm" variant="ghost" href={editHref}>
              Edit
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() => mutate("completed")}
          >
            Mark done
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => mutate("no_show")}
          >
            No show
          </Button>
        </div>
      ) : null}
    </div>
  );
}
