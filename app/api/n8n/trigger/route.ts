import { NextResponse } from "next/server";
import { z } from "zod";
import { n8nKeyMatches } from "@/lib/n8n/auth";
import { getN8nWritebackKey } from "@/lib/n8n/config";
import {
  triggerAppointmentCancelled,
  triggerAppointmentConfirmed,
  triggerBookingCreated,
  triggerJobDone,
  triggerMissedCall,
  triggerNewContact,
  triggerNewInquiry,
  triggerNoShow,
} from "@/lib/n8n/triggers";
import { getAdminSupabase } from "@/lib/supabase/admin";

const triggerSchema = z.object({
  tenantId: z.string().uuid(),
  contactId: z.string().uuid(),
  event: z.enum([
    "booking-created",
    "appointment-confirmed",
    "appointment-cancelled",
    "no-show",
    "job-done",
    "inquiry",
    "new-contact",
    "missed-call",
  ]),
  appointmentId: z.string().uuid().optional(),
});

/**
 * Platform to n8n trigger endpoint (spec 14.1). Nothing outside the platform
 * calls it, so it takes the same server-side key n8n uses, and it reports a
 * skipped trigger in the body rather than failing the request.
 */
export async function POST(request: Request) {
  if (!n8nKeyMatches(request.headers.get("x-n8n-key"), await getN8nWritebackKey())) {
    return NextResponse.json(
      { ok: false, code: "CRM_UNAUTHORIZED", message: "Missing or invalid X-N8N-Key." },
      { status: 401 },
    );
  }

  const parsed = triggerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message: "The trigger payload did not match the contract.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { ok: false, code: "CRM_CONFIG_MISSING", message: "Service role is not configured." },
      { status: 503 },
    );
  }

  const { tenantId, contactId, appointmentId } = parsed.data;

  switch (parsed.data.event) {
    case "booking-created":
    case "appointment-confirmed":
    case "appointment-cancelled":
    case "no-show":
    case "job-done": {
      if (!appointmentId) {
        return NextResponse.json(
          {
            ok: false,
            code: "CRM_VALIDATION_FAILED",
            message: "This event needs an appointmentId.",
          },
          { status: 400 },
        );
      }

      const result =
        parsed.data.event === "booking-created"
          ? await triggerBookingCreated(admin, tenantId, contactId, appointmentId)
          : parsed.data.event === "appointment-confirmed"
            ? await triggerAppointmentConfirmed(admin, tenantId, contactId, appointmentId)
            : parsed.data.event === "appointment-cancelled"
              ? await triggerAppointmentCancelled(admin, tenantId, contactId, appointmentId)
              : parsed.data.event === "no-show"
                ? await triggerNoShow(admin, tenantId, contactId, appointmentId)
                : await triggerJobDone(admin, tenantId, contactId, appointmentId);

      return NextResponse.json({ ok: true, ...result });
    }
    case "inquiry": {
      const result = await triggerNewInquiry(admin, tenantId, contactId);
      return NextResponse.json({ ok: true, ...result });
    }
    case "new-contact": {
      const result = await triggerNewContact(admin, tenantId, contactId);
      return NextResponse.json({ ok: true, ...result });
    }
    case "missed-call": {
      const result = await triggerMissedCall(admin, tenantId, contactId);
      return NextResponse.json({ ok: true, ...result });
    }
    default:
      return NextResponse.json(
        { ok: false, code: "CRM_VALIDATION_FAILED", message: "Unsupported event." },
        { status: 400 },
      );
  }
}
