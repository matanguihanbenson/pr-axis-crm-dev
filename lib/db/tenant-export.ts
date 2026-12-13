import "server-only";

import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { toCsv } from "@/lib/utils/csv";
import { query, type Result } from "./result";

export type ExportFormat = "contacts" | "backup";

const BACKUP_TENANT_COLUMNS =
  "id, slug, business_name, contact_name, contact_email, contact_phone, notify_email, notify_phone, booking_link, review_link, brand_color, timezone, status, plan, provider, a2p_status, theme, mode, business_address, business_hours, created_at";

export type ExportFile = {
  filename: string;
  contentType: string;
  body: string;
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function tenantExportFilename(slug: string, format: ExportFormat): string {
  return format === "contacts"
    ? `pr-axis-${slug}-contacts-${today()}.csv`
    : `pr-axis-${slug}-backup-${today()}.json`;
}

function client() {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");
  return admin;
}

/**
 * The full backup carries business records and settings, never a credential,
 * token or password: tenant_credentials is not read at all.
 */
export async function buildTenantExport(
  tenantId: string,
  format: ExportFormat,
): Promise<Result<ExportFile>> {
  try {
    const admin = client();

    const tenant = await query<Record<string, unknown> | null>(
      () => admin.from("tenants").select(BACKUP_TENANT_COLUMNS).eq("id", tenantId).maybeSingle(),
      "CRM_TENANT_NOT_FOUND",
    );
    if (!tenant.ok) return tenant;
    if (!tenant.data) return { ok: false, error: new AppError("CRM_TENANT_NOT_FOUND") };

    const contacts = await query<Array<Record<string, unknown>>>(
      () =>
        admin
          .from("contacts")
          .select(
            "id, name, email, phone, source, lifecycle, won_at, tags, notes, last_activity_at, replied, booked, no_show, job_done, review_left, created_at, deleted_at, companies(name)",
          )
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: true }),
      "CRM_VALIDATION_FAILED",
    );
    if (!contacts.ok) return contacts;

    const slug = String(tenant.data.slug);

    if (format === "contacts") {
      const rows: Array<Array<string | number | null>> = [
        ["Name", "Company", "Phone", "Email", "Last activity", "Contact since"],
      ];
      for (const contact of contacts.data) {
        // The file is the customer list, so it carries the won people only.
        if (contact.lifecycle !== "won") continue;
        const joined = contact.companies as { name: string } | { name: string }[] | null;
        const company = Array.isArray(joined) ? joined[0]?.name : joined?.name;
        rows.push([
          String(contact.name ?? ""),
          company ?? "",
          contact.phone === null ? "" : String(contact.phone),
          contact.email === null ? "" : String(contact.email),
          contact.last_activity_at === null ? "" : String(contact.last_activity_at),
          contact.won_at === null ? "" : String(contact.won_at),
        ]);
      }

      return {
        ok: true,
        data: {
          filename: tenantExportFilename(slug, "contacts"),
          contentType: "text/csv; charset=utf-8",
          body: toCsv(rows),
        },
      };
    }

    const [messages, appointments, forms, submissions, runs] = await Promise.all([
      query<Array<Record<string, unknown>>>(
        () =>
          admin
            .from("messages")
            .select(
              "id, contact_id, channel, direction, body, subject, status, provider_message_id, provider_error, workflow, sent_at, created_at, deleted_at",
            )
            .eq("tenant_id", tenantId)
            .order("created_at", { ascending: true }),
        "CRM_VALIDATION_FAILED",
      ),
      query<Array<Record<string, unknown>>>(
        () =>
          admin
            .from("appointments")
            .select(
              "id, contact_id, title, starts_at, ends_at, booking_date, status, calendar_event_id, created_at, deleted_at",
            )
            .eq("tenant_id", tenantId)
            .order("starts_at", { ascending: true }),
        "CRM_VALIDATION_FAILED",
      ),
      query<Array<Record<string, unknown>>>(
        () =>
          admin
            .from("forms")
            .select("id, name, fields, is_active, created_at, deleted_at")
            .eq("tenant_id", tenantId),
        "CRM_VALIDATION_FAILED",
      ),
      query<Array<Record<string, unknown>>>(
        () =>
          admin
            .from("form_submissions")
            .select("id, form_id, contact_id, payload, created_at, deleted_at")
            .eq("tenant_id", tenantId)
            .order("created_at", { ascending: true }),
        "CRM_VALIDATION_FAILED",
      ),
      // Counts and metadata only, per §4.4.3.
      query<Array<Record<string, unknown>>>(
        () =>
          admin
            .from("workflow_runs")
            .select("id, contact_id, workflow, event, channel, status, created_at")
            .eq("tenant_id", tenantId)
            .order("created_at", { ascending: true }),
        "CRM_VALIDATION_FAILED",
      ),
    ]);

    if (!messages.ok) return messages;
    if (!appointments.ok) return appointments;
    if (!forms.ok) return forms;
    if (!submissions.ok) return submissions;
    if (!runs.ok) return runs;

    return {
      ok: true,
      data: {
        filename: tenantExportFilename(slug, "backup"),
        contentType: "application/json; charset=utf-8",
        body: JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            tenant: tenant.data,
            contacts: contacts.data,
            messages: messages.data,
            appointments: appointments.data,
            forms: forms.data,
            formSubmissions: submissions.data,
            workflowRuns: runs.data,
          },
          null,
          2,
        ),
      },
    };
  } catch (cause) {
    if (cause instanceof AppError) return { ok: false, error: cause };
    throw cause;
  }
}

export async function buildCustomerExport(
  tenantId: string,
  contactId: string,
): Promise<Result<ExportFile>> {
  try {
    const admin = client();

    const contact = await query<Record<string, unknown> | null>(
      () =>
        admin
          .from("contacts")
          .select(
            "id, name, email, phone, source, lifecycle, won_at, tags, notes, last_activity_at, replied, booked, no_show, job_done, review_left, created_at, deleted_at",
          )
          .eq("tenant_id", tenantId)
          .eq("id", contactId)
          .maybeSingle(),
      "CRM_CONTACT_NOT_FOUND",
    );
    if (!contact.ok) return contact;
    if (!contact.data) return { ok: false, error: new AppError("CRM_CONTACT_NOT_FOUND") };

    const [messages, appointments, submissions] = await Promise.all([
      query<Array<Record<string, unknown>>>(
        () =>
          admin
            .from("messages")
            .select("id, channel, direction, body, subject, status, workflow, sent_at, created_at")
            .eq("tenant_id", tenantId)
            .eq("contact_id", contactId)
            .order("created_at", { ascending: true }),
        "CRM_CONTACT_NOT_FOUND",
      ),
      query<Array<Record<string, unknown>>>(
        () =>
          admin
            .from("appointments")
            .select("id, title, starts_at, ends_at, booking_date, status, created_at")
            .eq("tenant_id", tenantId)
            .eq("contact_id", contactId)
            .order("starts_at", { ascending: true }),
        "CRM_CONTACT_NOT_FOUND",
      ),
      query<Array<Record<string, unknown>>>(
        () =>
          admin
            .from("form_submissions")
            .select("id, form_id, payload, created_at")
            .eq("tenant_id", tenantId)
            .eq("contact_id", contactId)
            .order("created_at", { ascending: true }),
        "CRM_CONTACT_NOT_FOUND",
      ),
    ]);

    if (!messages.ok) return messages;
    if (!appointments.ok) return appointments;
    if (!submissions.ok) return submissions;

    const name = String(contact.data.name ?? "contact");
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40);

    return {
      ok: true,
      data: {
        filename: `pr-axis-customer-${slug || "contact"}-${today()}.json`,
        contentType: "application/json; charset=utf-8",
        body: JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            contact: contact.data,
            messages: messages.data,
            appointments: appointments.data,
            formSubmissions: submissions.data,
          },
          null,
          2,
        ),
      },
    };
  } catch (cause) {
    if (cause instanceof AppError) return { ok: false, error: cause };
    throw cause;
  }
}
