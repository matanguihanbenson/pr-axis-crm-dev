import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { readFeatureEnabled } from "@/lib/db/module-features";
import type { ModuleId } from "@/lib/modules";
import { workflowRunAllowed } from "@/lib/workflows";
import { parentWorkflow, postTrigger, readTriggerTarget } from "./client";
import { resolveN8nWebhookUrl, type N8nWebhookPath } from "./config";
import { triggerRunId } from "./run-id";
import type { N8nBooking, N8nLead, N8nTriggerEvent, TriggerResult } from "./types";

/**
 * The five webhook paths are fixed (n8n webhook settings spec 8). The confirm
 * workflow also answers a confirmation or a cancellation, and the instant
 * reply workflow answers a new chat contact, so those events reuse its path.
 */
const WEBHOOK_PATH: Record<N8nTriggerEvent, N8nWebhookPath> = {
  "booking-created": "booking-created",
  "appointment-confirmed": "booking-created",
  "appointment-cancelled": "booking-created",
  "no-show": "no-show",
  "job-done": "job-done",
  inquiry: "inquiry",
  "new-contact": "inquiry",
  "missed-call": "missed-call",
};

const CONTACT_COLUMNS =
  "id, name, phone, email, source, last_activity_at, replied, booked, no_show, job_done, review_left";

const TENANT_COLUMNS =
  "id, slug, business_name, booking_link, review_link, message_name, business_phone, timezone, provider, phone_number, status, workflows_paused, workflow_switches, deleted_at";

type TriggerContact = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  source: string;
  last_activity_at: string | null;
  replied: boolean;
  booked: boolean;
  no_show: boolean;
  job_done: boolean;
  review_left: boolean;
};

type TriggerTenant = {
  id: string;
  slug: string;
  business_name: string;
  booking_link: string | null;
  review_link: string | null;
  message_name: string | null;
  business_phone: string | null;
  timezone: string | null;
  provider: string;
  phone_number: string | null;
  status: string;
  workflows_paused: boolean;
  workflow_switches: unknown;
  deleted_at: string | null;
};

type TriggerAppointment = {
  id: string;
  starts_at: string | null;
  ends_at: string | null;
  status: string;
  is_test: boolean;
};

function toLead(contact: TriggerContact, overrides: Partial<N8nLead> = {}): N8nLead {
  return {
    id: contact.id,
    name: contact.name,
    phone: contact.phone,
    email: contact.email,
    source: contact.source,
    lastActivityAt: contact.last_activity_at,
    replied: contact.replied,
    booked: contact.booked,
    noShow: contact.no_show,
    jobDone: contact.job_done,
    reviewLeft: contact.review_left,
    ...overrides,
  };
}

function toBooking(appointment: TriggerAppointment): N8nBooking {
  return {
    appointmentId: appointment.id,
    appointmentTime: appointment.starts_at,
    endsAt: appointment.ends_at,
    status: appointment.status,
  };
}

async function loadOne<T>(
  admin: SupabaseClient,
  table: "tenants" | "contacts" | "appointments",
  columns: string,
  tenantId: string,
  id: string,
): Promise<T | null> {
  // tenants is keyed by id and has no tenant_id column; the other tables carry
  // both, and must be scoped to the tenant as well as the row.
  const scoped = table === "tenants"
    ? admin.from(table).select(columns).eq("id", id)
    : admin.from(table).select(columns).eq("tenant_id", tenantId).eq("id", id);

  const { data, error } = await scoped.maybeSingle<T>();

  if (error) {
    throw new AppError("CRM_WORKFLOW_FAILED", {
      detail: { stage: "trigger-read", table, message: error.message },
    });
  }
  return data;
}

type DispatchInput = {
  tenantId: string;
  contactId: string;
  moduleId: ModuleId;
  featureId: string;
  event: N8nTriggerEvent;
  leadOverrides?: Partial<N8nLead>;
  appointmentId?: string;
  /** The id of this business event: the appointment, the call or the message. */
  eventKey?: string;
};

/**
 * One delivery path for every trigger: check the module and the tenant, load
 * the lead, build the payload, POST it. A skip returns a reason, a delivery
 * failure becomes a health event, and nothing here throws into the caller.
 */
async function dispatch(admin: SupabaseClient, input: DispatchInput): Promise<TriggerResult> {
  try {
    const target = await readTriggerTarget(admin, input.tenantId, input.moduleId);
    if (!target.enabled) {
      return { delivered: false, reason: `${input.moduleId} is off for this tenant.` };
    }

    if (
      !(await readFeatureEnabled(admin, input.tenantId, input.moduleId, input.featureId))
    ) {
      return {
        delivered: false,
        reason: `${input.moduleId} feature ${input.featureId} is off for this tenant.`,
      };
    }

    const workflow = parentWorkflow(input.moduleId);
    if (!workflow) {
      return { delivered: false, reason: `${input.moduleId} has no parent workflow.` };
    }

    const url = await resolveN8nWebhookUrl(WEBHOOK_PATH[input.event], {
      id: input.tenantId,
    });
    if (!url) {
      // No address anywhere is a configuration gap the admin must see, not a
      // silent skip: the action completed and nothing will ever be sent.
      const error = new AppError("CRM_N8N_NOT_CONFIGURED", {
        detail: { stage: "trigger", event: input.event, workflow },
      });
      await logHealthEvent(admin, error, {
        tenantId: input.tenantId,
        module: input.moduleId,
        workflow,
      });
      return { delivered: false, reason: error.message };
    }

    const tenant = await loadOne<TriggerTenant>(
      admin,
      "tenants",
      TENANT_COLUMNS,
      input.tenantId,
      input.tenantId,
    );
    if (!tenant) return { delivered: false, reason: "That tenant does not exist." };
    if (tenant.deleted_at || tenant.status === "offboarded" || tenant.status === "paused") {
      return { delivered: false, reason: "Workflows are off for this tenant." };
    }
    // One gate for the master switch and this workflow's own switch.
    if (!workflowRunAllowed(tenant, workflow, input.moduleId)) {
      return {
        delivered: false,
        reason: tenant.workflows_paused
          ? "Workflows are off for this tenant."
          : `${workflow} is off for this tenant.`,
      };
    }

    const contact = await loadOne<TriggerContact>(
      admin,
      "contacts",
      CONTACT_COLUMNS,
      input.tenantId,
      input.contactId,
    );
    if (!contact) return { delivered: false, reason: "That contact does not exist." };

    const appointment = input.appointmentId
      ? await loadOne<TriggerAppointment>(
          admin,
          "appointments",
          "id, starts_at, ends_at, status, is_test",
          input.tenantId,
          input.appointmentId,
        )
      : null;
    if (input.appointmentId && !appointment) {
      return { delivered: false, reason: "That appointment does not exist." };
    }
    if (appointment?.is_test) {
      return { delivered: false, reason: "Test bookings do not trigger workflows." };
    }

    // A stored webhook URL is tenant plumbing, never part of the payload.
    const moduleConfig = { ...target.config };
    delete moduleConfig.webhookUrl;

    const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ?? null;
    // A message must never carry a link to a booking page that is turned off:
    // the module switch gates the page, the stored link stays in the database.
    const bookingOpen = await readFeatureEnabled(
      admin,
      input.tenantId,
      "booking_page",
      "booking_form",
    );

    // SEC-303. The run id names the business event, so a retry that
    // arrives while the first answer is slow reuses the run and does not post a
    // second send. Two different events always name two runs, even a second
    // apart. A caller with no event identity gets a fresh key, because the app
    // must not guess that two posts are the same event.
    const eventKey =
      input.eventKey ?? input.appointmentId ?? crypto.randomUUID();
    const runId = triggerRunId({
      tenantId: input.tenantId,
      moduleId: input.moduleId,
      event: input.event,
      eventKey,
    });

    return await postTrigger(admin, {
      tenantId: input.tenantId,
      moduleId: input.moduleId,
      workflow,
      event: input.event,
      url,
      runId,
      payload: {
        lead: toLead(contact, input.leadOverrides),
        event: input.event,
        config: {
          businessName: tenant.business_name,
          bookingLink: bookingOpen ? tenant.booking_link : null,
          reviewLink: tenant.review_link,
          messageName: tenant.message_name,
          businessPhone: tenant.business_phone,
          timezone: tenant.timezone,
          provider: tenant.provider,
          phoneNumber: tenant.phone_number,
          bookingPage: bookingOpen && appUrl ? `${appUrl}/booking/${tenant.slug}` : null,
          ...moduleConfig,
        },
        ...(appointment ? { booking: toBooking(appointment) } : {}),
      },
    });
  } catch (cause) {
    const error =
      cause instanceof AppError
        ? cause
        : new AppError("CRM_WORKFLOW_FAILED", {
            detail: {
              stage: "trigger",
              event: input.event,
              cause: cause instanceof Error ? cause.message : String(cause),
            },
          });

    await logHealthEvent(admin, error, {
      tenantId: input.tenantId,
      module: input.moduleId,
      workflow: parentWorkflow(input.moduleId),
    });

    return { delivered: false, reason: error.message };
  }
}

export async function triggerBookingCreated(
  admin: SupabaseClient,
  tenantId: string,
  contactId: string,
  appointmentId: string,
): Promise<TriggerResult> {
  return dispatch(admin, {
    tenantId,
    contactId,
    appointmentId,
    eventKey: appointmentId,
    moduleId: "appointment",
    featureId: "booking_confirmation",
    event: "booking-created",
    leadOverrides: { booked: true },
  });
}

export async function triggerAppointmentConfirmed(
  admin: SupabaseClient,
  tenantId: string,
  contactId: string,
  appointmentId: string,
): Promise<TriggerResult> {
  return dispatch(admin, {
    tenantId,
    contactId,
    appointmentId,
    eventKey: appointmentId,
    moduleId: "appointment",
    featureId: "booking_confirmation",
    event: "appointment-confirmed",
    leadOverrides: { booked: true },
  });
}

export async function triggerAppointmentCancelled(
  admin: SupabaseClient,
  tenantId: string,
  contactId: string,
  appointmentId: string,
): Promise<TriggerResult> {
  return dispatch(admin, {
    tenantId,
    contactId,
    appointmentId,
    eventKey: appointmentId,
    moduleId: "appointment",
    featureId: "booking_confirmation",
    event: "appointment-cancelled",
  });
}

export async function triggerNoShow(
  admin: SupabaseClient,
  tenantId: string,
  contactId: string,
  appointmentId: string,
): Promise<TriggerResult> {
  return dispatch(admin, {
    tenantId,
    contactId,
    appointmentId,
    eventKey: appointmentId,
    moduleId: "no_show",
    featureId: "no_show_followup",
    event: "no-show",
    leadOverrides: { noShow: true },
  });
}

export async function triggerJobDone(
  admin: SupabaseClient,
  tenantId: string,
  contactId: string,
  appointmentId: string,
): Promise<TriggerResult> {
  return dispatch(admin, {
    tenantId,
    contactId,
    appointmentId,
    eventKey: appointmentId,
    moduleId: "review_request",
    featureId: "review_send",
    event: "job-done",
    leadOverrides: { jobDone: true },
  });
}

export async function triggerNewInquiry(
  admin: SupabaseClient,
  tenantId: string,
  contactId: string,
  eventKey?: string,
): Promise<TriggerResult> {
  return dispatch(admin, {
    tenantId,
    contactId,
    eventKey,
    moduleId: "instant_reply",
    featureId: "instant_auto_reply",
    event: "inquiry",
  });
}

export async function triggerNewContact(
  admin: SupabaseClient,
  tenantId: string,
  contactId: string,
  eventKey?: string,
): Promise<TriggerResult> {
  return dispatch(admin, {
    tenantId,
    contactId,
    eventKey,
    moduleId: "instant_reply",
    featureId: "instant_auto_reply",
    event: "new-contact",
  });
}

export async function triggerMissedCall(
  admin: SupabaseClient,
  tenantId: string,
  contactId: string,
  eventKey?: string,
): Promise<TriggerResult> {
  return dispatch(admin, {
    tenantId,
    contactId,
    eventKey,
    moduleId: "missed_call",
    featureId: "missed_call",
    event: "missed-call",
  });
}
