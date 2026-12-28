import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DATA_EXPORT_PAGE_SIZE,
  exportJson,
} from "@/lib/data-export";
import { AppError } from "@/lib/errors";

/**
 * The owner's whole-business JSON export. Every read is one fixed query held
 * to the tenant id given by the session, a page at a time, and no row is read
 * on its own. Secret tables and columns are never selected: credential tables
 * are never read at all, and tokens, file storage paths, and module config are
 * left out of the select lists.
 */

type Row = Record<string, unknown>;

type PageResult = { data: unknown; error: unknown };

type PageFetcher = (from: number, to: number) => PromiseLike<PageResult>;

function readFailed(detail?: Record<string, unknown>): AppError {
  return new AppError("CRM_DATA_FAILED", detail ? { detail } : undefined);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function str(value: unknown): string | null {
  return typeof value === "string" ? value : value == null ? null : String(value);
}

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  return str(value);
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function personName(row: Row): string {
  const full = text(row.full_name ?? row.name).trim();
  return full || text(row.email);
}

async function* pagedRows(
  pageSize: number,
  fetchPage: PageFetcher,
): AsyncGenerator<Row[]> {
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await fetchPage(offset, offset + pageSize - 1);
    if (error) {
      throw readFailed({
        thrown: error instanceof Error ? error.message : String(error),
      });
    }
    const rows = Array.isArray(data) ? (data as Row[]) : [];
    if (rows.length === 0) return;
    yield rows;
    if (rows.length < pageSize) return;
  }
}

const BUSINESS_COLUMNS =
  "id, slug, business_name, contact_name, contact_email, contact_phone, notify_email, notify_phone, email_sender_name, email_reply_to, email_signature, booking_link, review_link, booking_link_active, business_address, business_phone, phone_number, message_name, business_hours, booking_slot_minutes, booking_max_per_hour, booking_max_per_day, booking_window_start, booking_window_end, booking_meeting_methods, booking_intro, booking_availability, booking_buffer_minutes, booking_min_notice_minutes, booking_days_off, work_word, services, logo_url, payment_instructions, brand_color, theme, mode, currency_code, timezone, status, plan, plan_period_end, scheduled_plan, scheduled_plan_at, review_mode, created_at, updated_at";

const CONTACT_COLUMNS =
  "id, company_id, name, phone, email, source, lifecycle, won_at, lost_at, lost_reason, later_until, tags, custom_fields, last_activity_at, replied, booked, no_show, job_done, review_left, review_link_sent_at, notes, created_at, updated_at, deleted_at, archived_at";

const COMPANY_COLUMNS =
  "id, name, phone, email, website, notes, archived_at, created_at, updated_at";

const DEAL_COLUMNS =
  "id, pipeline_id, stage_id, contact_id, title, value_amount, value_currency_code, value_original_amount, value_original_currency, value_exchange_rate, value_rate_source, value_converted_at, tags, expected_close_date, notes, next_action, action_due, action_owner, last_follow_up_outcome, position, closed_at, deleted_at, created_at, updated_at";

const QUOTE_COLUMNS =
  "id, contact_id, service_id, number, title, status, valid_until, note, sent_at, decided_at, answer_source, created_at, updated_at";

const QUOTE_LINE_COLUMNS =
  "id, quote_id, description, quantity, unit_price_cents, position, created_at";

const INVOICE_COLUMNS =
  "id, number, company_id, contact_id, quote_id, issue_date, due_date, currency, note, state, total_cents, paid_by_payments, sent_at, paid_at, voided_at, created_at, updated_at";

const INVOICE_LINE_COLUMNS =
  "id, invoice_id, description, quantity, unit_price_cents, amount_cents, position, created_at";

const PAYMENT_COLUMNS =
  "id, invoice_id, amount_cents, paid_on, method, note, recorded_by, created_at";

const VISIT_COLUMNS =
  "id, contact_id, title, starts_at, ends_at, booking_date, meeting_method, service_id, staff_user_id, staff_name, status, is_test, notes, price_cents, deleted_at, created_at, updated_at";

const TASK_COLUMNS =
  "id, title, note, due_date, owner, status, done_at, contact_id, company_id, opportunity_id, project_id, created_at, updated_at";

const PROJECT_COLUMNS =
  "id, name, company_id, contact_id, value_cents, start_date, due_date, stage, notes, created_at, updated_at";

const SERVICE_COLUMNS =
  "id, name, price_cents, length_minutes, description, is_active, created_at, updated_at";

const TEMPLATE_COLUMNS =
  "id, name, kind, subject, blocks, accent_color, font, created_at, updated_at";

const FIELD_DEF_COLUMNS =
  "id, record_type, label, type, choices, is_required, position, retired_at, created_by, created_at, updated_at";

const FIELD_VALUE_COLUMNS =
  "id, field_id, record_id, value_text, created_at, updated_at";

const AUTOMATION_COLUMNS =
  "id, name, active, trigger_type, trigger_stage_id, delay_minutes, trigger_hours_before, steps, created_at, updated_at";

const MODULE_PURCHASE_COLUMNS =
  "id, module_code, billing, amount_cents, currency, paid_at, created_at";

const FILE_COLUMNS =
  "id, contact_id, company_id, name, size_bytes, mime_type, added_by, created_at";

function mapBusiness(row: Row, modules: Row[], features: Row[]): Row {
  return {
    id: str(row.id),
    slug: str(row.slug),
    business_name: str(row.business_name),
    contact_name: str(row.contact_name),
    contact_email: str(row.contact_email),
    contact_phone: str(row.contact_phone),
    notify_email: str(row.notify_email),
    notify_phone: str(row.notify_phone),
    email_sender_name: str(row.email_sender_name),
    email_reply_to: str(row.email_reply_to),
    email_signature: str(row.email_signature),
    booking_link: str(row.booking_link),
    review_link: str(row.review_link),
    booking_link_active: row.booking_link_active === true,
    business_address: str(row.business_address),
    business_phone: str(row.business_phone),
    phone_number: str(row.phone_number),
    message_name: str(row.message_name),
    business_hours: row.business_hours ?? null,
    booking_slot_minutes: num(row.booking_slot_minutes),
    booking_max_per_hour: num(row.booking_max_per_hour),
    booking_max_per_day: num(row.booking_max_per_day),
    booking_window_start: str(row.booking_window_start),
    booking_window_end: str(row.booking_window_end),
    booking_meeting_methods: row.booking_meeting_methods ?? null,
    booking_intro: str(row.booking_intro),
    booking_availability: row.booking_availability ?? null,
    booking_buffer_minutes: num(row.booking_buffer_minutes),
    booking_min_notice_minutes: num(row.booking_min_notice_minutes),
    booking_days_off: row.booking_days_off ?? null,
    work_word: str(row.work_word),
    services: row.services ?? [],
    logo_url: str(row.logo_url),
    payment_instructions: str(row.payment_instructions),
    brand_color: str(row.brand_color),
    theme: str(row.theme),
    mode: str(row.mode),
    timezone: str(row.timezone),
    currency_code: str(row.currency_code),
    plan: str(row.plan),
    plan_period_end: iso(row.plan_period_end),
    scheduled_plan: str(row.scheduled_plan),
    scheduled_plan_at: iso(row.scheduled_plan_at),
    status: str(row.status),
    review_mode: str(row.review_mode),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
    modules,
    features,
  };
}

function mapContact(row: Row): Row {
  return {
    id: str(row.id),
    company_id: str(row.company_id),
    name: str(row.name),
    phone: str(row.phone),
    email: str(row.email),
    source: str(row.source),
    lifecycle: str(row.lifecycle),
    won_at: iso(row.won_at),
    lost_at: iso(row.lost_at),
    lost_reason: str(row.lost_reason),
    later_until: iso(row.later_until),
    tags: Array.isArray(row.tags) ? row.tags : [],
    custom_fields: row.custom_fields ?? {},
    last_activity_at: iso(row.last_activity_at),
    replied: row.replied === true,
    booked: row.booked === true,
    no_show: row.no_show === true,
    job_done: row.job_done === true,
    review_left: row.review_left === true,
    review_link_sent_at: iso(row.review_link_sent_at),
    notes: str(row.notes),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
    deleted_at: iso(row.deleted_at),
    archived_at: iso(row.archived_at),
  };
}

function mapCompany(row: Row): Row {
  return {
    id: str(row.id),
    name: str(row.name),
    phone: str(row.phone),
    email: str(row.email),
    website: str(row.website),
    notes: str(row.notes),
    archived_at: iso(row.archived_at),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapDeal(row: Row): Row {
  return {
    id: str(row.id),
    pipeline_id: str(row.pipeline_id),
    stage_id: str(row.stage_id),
    contact_id: str(row.contact_id),
    title: str(row.title),
    value_amount: num(row.value_amount),
    value_currency_code: str(row.value_currency_code),
    value_original_amount: num(row.value_original_amount),
    value_original_currency: str(row.value_original_currency),
    value_exchange_rate: num(row.value_exchange_rate),
    value_rate_source: str(row.value_rate_source),
    value_converted_at: iso(row.value_converted_at),
    tags: Array.isArray(row.tags) ? row.tags : [],
    expected_close_date: iso(row.expected_close_date),
    notes: str(row.notes),
    next_action: str(row.next_action),
    action_due: iso(row.action_due),
    action_owner: str(row.action_owner),
    last_follow_up_outcome: str(row.last_follow_up_outcome),
    position: num(row.position),
    closed_at: iso(row.closed_at),
    deleted_at: iso(row.deleted_at),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapQuote(row: Row, lines: Row[], currency: string): Row {
  return {
    id: str(row.id),
    contact_id: str(row.contact_id),
    service_id: str(row.service_id),
    number: str(row.number),
    title: str(row.title),
    status: str(row.status),
    valid_until: iso(row.valid_until),
    note: str(row.note),
    sent_at: iso(row.sent_at),
    decided_at: iso(row.decided_at),
    answer_source: str(row.answer_source),
    currency,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
    lines: [...lines]
      .sort(
        (left, right) =>
          (num(left.position) ?? 0) - (num(right.position) ?? 0) ||
          text(left.id).localeCompare(text(right.id)),
      )
      .map((line) => ({
        id: str(line.id),
        description: str(line.description),
        quantity: num(line.quantity),
        unit_price_cents: num(line.unit_price_cents),
        currency,
        position: num(line.position),
        created_at: iso(line.created_at),
      })),
  };
}

function mapInvoice(row: Row, lines: Row[]): Row {
  const currency = str(row.currency) ?? "USD";
  return {
    id: str(row.id),
    number: str(row.number),
    company_id: str(row.company_id),
    contact_id: str(row.contact_id),
    quote_id: str(row.quote_id),
    issue_date: iso(row.issue_date),
    due_date: iso(row.due_date),
    currency,
    note: str(row.note),
    state: str(row.state),
    total_cents: num(row.total_cents),
    paid_by_payments: row.paid_by_payments === true,
    sent_at: iso(row.sent_at),
    paid_at: iso(row.paid_at),
    voided_at: iso(row.voided_at),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
    lines: [...lines]
      .sort(
        (left, right) =>
          (num(left.position) ?? 0) - (num(right.position) ?? 0) ||
          text(left.id).localeCompare(text(right.id)),
      )
      .map((line) => ({
        id: str(line.id),
        description: str(line.description),
        quantity: num(line.quantity),
        unit_price_cents: num(line.unit_price_cents),
        amount_cents: num(line.amount_cents),
        currency,
        position: num(line.position),
        created_at: iso(line.created_at),
      })),
  };
}

function mapPayment(
  row: Row,
  invoice: { number: string | null; currency: string } | undefined,
  fallbackCurrency: string,
): Row {
  return {
    id: str(row.id),
    invoice_id: str(row.invoice_id),
    invoice_number: invoice?.number ?? null,
    amount_cents: num(row.amount_cents),
    currency: invoice?.currency ?? fallbackCurrency,
    paid_on: iso(row.paid_on),
    method: str(row.method),
    note: str(row.note),
    recorded_by: str(row.recorded_by),
    created_at: iso(row.created_at),
  };
}

function mapVisit(row: Row, currency: string): Row {
  return {
    id: str(row.id),
    contact_id: str(row.contact_id),
    title: str(row.title),
    starts_at: iso(row.starts_at),
    ends_at: iso(row.ends_at),
    booking_date: iso(row.booking_date),
    meeting_method: row.meeting_method ?? null,
    service_id: str(row.service_id),
    staff_user_id: str(row.staff_user_id),
    staff_name: str(row.staff_name),
    status: str(row.status),
    is_test: row.is_test === true,
    notes: str(row.notes),
    price_cents: num(row.price_cents),
    currency,
    deleted_at: iso(row.deleted_at),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapTask(row: Row): Row {
  return {
    id: str(row.id),
    title: str(row.title),
    note: str(row.note),
    due_date: iso(row.due_date),
    owner: str(row.owner),
    status: str(row.status),
    done_at: iso(row.done_at),
    contact_id: str(row.contact_id),
    company_id: str(row.company_id),
    opportunity_id: str(row.opportunity_id),
    project_id: str(row.project_id),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapProject(row: Row, currency: string): Row {
  return {
    id: str(row.id),
    name: str(row.name),
    company_id: str(row.company_id),
    contact_id: str(row.contact_id),
    value_cents: num(row.value_cents),
    currency,
    start_date: iso(row.start_date),
    due_date: iso(row.due_date),
    stage: str(row.stage),
    notes: str(row.notes),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapService(row: Row, currency: string): Row {
  return {
    id: str(row.id),
    name: str(row.name),
    price_cents: num(row.price_cents),
    currency,
    length_minutes: num(row.length_minutes),
    description: str(row.description),
    is_active: row.is_active === true,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapTemplate(row: Row): Row {
  return {
    id: str(row.id),
    name: str(row.name),
    kind: str(row.kind),
    subject: str(row.subject),
    blocks: row.blocks ?? [],
    accent_color: str(row.accent_color),
    font: str(row.font),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapFieldDef(row: Row): Row {
  return {
    id: str(row.id),
    record_type: str(row.record_type),
    label: str(row.label),
    type: str(row.type),
    choices: row.choices ?? [],
    is_required: row.is_required === true,
    position: num(row.position),
    retired_at: iso(row.retired_at),
    created_by: str(row.created_by),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapFieldValue(row: Row): Row {
  return {
    id: str(row.id),
    field_id: str(row.field_id),
    record_id: str(row.record_id),
    value_text: str(row.value_text),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapAutomationSteps(raw: unknown): Row[] {
  if (!Array.isArray(raw)) return [];
  const steps: Row[] = [];
  for (const candidate of raw) {
    if (!candidate || typeof candidate !== "object") continue;
    const step = candidate as Row;
    const action = str(step.action);
    if (!action) continue;
    if (action === "send_email") {
      steps.push({
        action,
        template_id: str(step.templateId) ?? str(step.template_id),
      });
    } else if (action === "add_note") {
      steps.push({ action, text: str(step.text) });
    } else {
      // Unknown actions keep only their name, never extra fields that could
      // carry a key.
      steps.push({ action });
    }
  }
  return steps;
}

function mapAutomation(row: Row): Row {
  return {
    id: str(row.id),
    name: str(row.name),
    active: row.active === true,
    trigger_type: str(row.trigger_type),
    trigger_stage_id: str(row.trigger_stage_id),
    delay_minutes: num(row.delay_minutes),
    trigger_hours_before: num(row.trigger_hours_before),
    steps: mapAutomationSteps(row.steps),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapModulePurchase(row: Row): Row {
  return {
    id: str(row.id),
    module_code: str(row.module_code),
    billing: str(row.billing),
    amount_cents: num(row.amount_cents),
    currency: str(row.currency),
    paid_at: iso(row.paid_at),
    created_at: iso(row.created_at),
  };
}

function mapFile(row: Row, uploaderNames: Map<string, string>): Row {
  const uploaderId = str(row.added_by);
  return {
    id: str(row.id),
    contact_id: str(row.contact_id),
    company_id: str(row.company_id),
    name: str(row.name),
    size_bytes: num(row.size_bytes),
    mime_type: str(row.mime_type),
    uploader_id: uploaderId,
    uploader_name: uploaderId ? (uploaderNames.get(uploaderId) ?? null) : null,
    created_at: iso(row.created_at),
  };
}

async function quoteLinesByQuote(
  supabase: SupabaseClient,
  quoteIds: string[],
): Promise<Map<string, Row[]>> {
  const grouped = new Map<string, Row[]>();
  if (quoteIds.length === 0) return grouped;
  // quote_lines carries no tenant id; the ids come from the tenant-scoped quote
  // page above, and the table's policy binds each line to its quote's tenant.
  const { data, error } = await supabase
    .from("quote_lines")
    .select(QUOTE_LINE_COLUMNS)
    .in("quote_id", quoteIds)
    .order("position", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw readFailed();
  for (const row of (data ?? []) as Row[]) {
    const key = text(row.quote_id);
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }
  return grouped;
}

async function invoiceLinesByInvoice(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceIds: string[],
): Promise<Map<string, Row[]>> {
  const grouped = new Map<string, Row[]>();
  if (invoiceIds.length === 0) return grouped;
  const { data, error } = await supabase
    .from("customer_invoice_lines")
    .select(INVOICE_LINE_COLUMNS)
    .eq("tenant_id", tenantId)
    .in("invoice_id", invoiceIds)
    .order("position", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw readFailed();
  for (const row of (data ?? []) as Row[]) {
    const key = text(row.invoice_id);
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }
  return grouped;
}

async function invoiceInfoForPayments(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceIds: string[],
): Promise<Map<string, { number: string | null; currency: string }>> {
  const info = new Map<string, { number: string | null; currency: string }>();
  if (invoiceIds.length === 0) return info;
  const { data, error } = await supabase
    .from("customer_invoices")
    .select("id, number, currency")
    .eq("tenant_id", tenantId)
    .in("id", invoiceIds);
  if (error) throw readFailed();
  for (const row of (data ?? []) as Row[]) {
    const id = str(row.id);
    if (!id) continue;
    info.set(id, {
      number: str(row.number),
      currency: str(row.currency) ?? "USD",
    });
  }
  return info;
}

export type TenantDataExportOptions = {
  now?: Date;
  pageSize?: number;
};

/**
 * Streams the whole-business JSON a piece at a time. The tenant id is the
 * only scope: it comes from the caller's session and every table read holds
 * to it. Each table is read in pages in a stable order, so a large business
 * never loads all its rows at once.
 */
export async function* tenantDataExportChunks(
  supabase: SupabaseClient,
  tenantId: string,
  options: TenantDataExportOptions = {},
): AsyncGenerator<string> {
  const now = options.now ?? new Date();
  const pageSize = Math.max(1, Math.trunc(options.pageSize ?? DATA_EXPORT_PAGE_SIZE));

  const tenantResult = await supabase
    .from("tenants")
    .select(BUSINESS_COLUMNS)
    .eq("id", tenantId)
    .maybeSingle();
  if (tenantResult.error || !tenantResult.data) throw readFailed();
  const businessRow = tenantResult.data as Row;
  const currency =
    str(businessRow.currency_code)?.trim() ||
    "USD";

  const teamResult = await supabase.rpc("team_list_people");
  if (teamResult.error) throw readFailed();
  const teamRows = Array.isArray(teamResult.data) ? (teamResult.data as Row[]) : [];
  const uploaderNames = new Map<string, string>();
  for (const row of teamRows) {
    const id = str(row.user_id);
    if (id) uploaderNames.set(id, personName(row));
  }
  const team = teamRows.map((row) => ({
    name: personName(row),
    email: text(row.email),
    role: text(row.role),
    joined_at: iso(row.joined_at),
  }));

  // Module flags are part of the business object, so they are read before the
  // first bytes go out. Both tables are small and still paged.
  const modules: Row[] = [];
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("tenant_modules")
      .select("module_id, enabled, enabled_at")
      .eq("tenant_id", tenantId)
      .order("module_id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      modules.push({
        module_id: str(row.module_id),
        enabled: row.enabled === true,
        enabled_at: iso(row.enabled_at),
      });
    }
  }
  const features: Row[] = [];
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("tenant_module_features")
      .select("module_id, feature_id, enabled")
      .eq("tenant_id", tenantId)
      .order("module_id", { ascending: true })
      .order("feature_id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      features.push({
        module_id: str(row.module_id),
        feature_id: str(row.feature_id),
        enabled: row.enabled === true,
      });
    }
  }

  const business = mapBusiness(businessRow, modules, features);
  yield `{"exported_at":${exportJson(now.toISOString())},"business":${exportJson(business)}`;
  yield `,"team":${exportJson(team)}`;

  yield `,"contacts":[`;
  let first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("contacts")
      .select(CONTACT_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapContact(row))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"companies":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("companies")
      .select(COMPANY_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapCompany(row))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"deals":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("opportunities")
      .select(DEAL_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapDeal(row))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"leads":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("contacts")
      .select(CONTACT_COLUMNS)
      .eq("tenant_id", tenantId)
      .in("lifecycle", ["lead", "later"])
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapContact(row))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"quotes":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("quotes")
      .select(QUOTE_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    const quoteIds = page
      .map((row) => str(row.id))
      .filter((id): id is string => Boolean(id));
    const lines = await quoteLinesByQuote(supabase, quoteIds);
    for (const row of page) {
      const id = str(row.id) ?? "";
      yield `${first ? "" : ","}${exportJson(mapQuote(row, lines.get(id) ?? [], currency))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"invoices":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("customer_invoices")
      .select(INVOICE_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    const invoiceIds = page
      .map((row) => str(row.id))
      .filter((id): id is string => Boolean(id));
    const lines = await invoiceLinesByInvoice(supabase, tenantId, invoiceIds);
    for (const row of page) {
      const id = str(row.id) ?? "";
      yield `${first ? "" : ","}${exportJson(mapInvoice(row, lines.get(id) ?? []))}`;
      first = false;
    }
  }
  yield "]";

  // The export keeps every payment row on purpose, a refunded one too: it is
  // the owner's history, not a money total.
  yield `,"payments":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("customer_invoice_payments")
      .select(PAYMENT_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    const invoiceIds = [
      ...new Set(
        page
          .map((row) => str(row.invoice_id))
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const invoices = await invoiceInfoForPayments(supabase, tenantId, invoiceIds);
    for (const row of page) {
      const invoiceId = str(row.invoice_id) ?? "";
      yield `${first ? "" : ","}${exportJson(
        mapPayment(row, invoices.get(invoiceId), currency),
      )}`;
      first = false;
    }
  }
  yield "]";

  yield `,"visits":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("appointments")
      .select(VISIT_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapVisit(row, currency))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"tasks":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("tasks")
      .select(TASK_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapTask(row))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"projects":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("projects")
      .select(PROJECT_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapProject(row, currency))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"time_entries":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("time_entries")
      .select(
        "id, project_id, task_id, contact_id, company_id, note, minutes, spent_on, created_by, started_at, created_at",
      )
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson({
        id: str(row.id),
        project_id: str(row.project_id),
        task_id: str(row.task_id),
        contact_id: str(row.contact_id),
        company_id: str(row.company_id),
        note: str(row.note),
        minutes: num(row.minutes),
        spent_on: iso(row.spent_on),
        member: uploaderNames.get(str(row.created_by) ?? "") ?? null,
        started_at: iso(row.started_at),
        created_at: iso(row.created_at),
      })}`;
      first = false;
    }
  }
  yield "]";

  yield `,"expenses":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("expenses")
      .select(
        "id, spent_on, paid_to, amount_cents, currency, category, project_id, contact_id, note, receipt_name, created_by, created_at",
      )
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson({
        id: str(row.id),
        spent_on: iso(row.spent_on),
        paid_to: str(row.paid_to),
        amount_cents: num(row.amount_cents),
        currency: str(row.currency) ?? currency,
        category: str(row.category),
        project_id: str(row.project_id),
        contact_id: str(row.contact_id),
        note: str(row.note),
        receipt_name: str(row.receipt_name),
        recorded_by: uploaderNames.get(str(row.created_by) ?? "") ?? null,
        created_at: iso(row.created_at),
      })}`;
      first = false;
    }
  }
  yield "]";

  yield `,"services":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("services")
      .select(SERVICE_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapService(row, currency))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"templates":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("email_templates")
      .select(TEMPLATE_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapTemplate(row))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"custom_field_defs":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("custom_field_defs")
      .select(FIELD_DEF_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapFieldDef(row))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"custom_field_values":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("custom_field_values")
      .select(FIELD_VALUE_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapFieldValue(row))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"automations":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("automations")
      .select(AUTOMATION_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapAutomation(row))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"modules_bought":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("module_entitlements")
      .select(MODULE_PURCHASE_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapModulePurchase(row))}`;
      first = false;
    }
  }
  yield "]";

  yield `,"files":[`;
  first = true;
  for await (const page of pagedRows(pageSize, (from, to) =>
    supabase
      .from("record_files")
      .select(FILE_COLUMNS)
      .eq("tenant_id", tenantId)
      .order("id", { ascending: true })
      .range(from, to),
  )) {
    for (const row of page) {
      yield `${first ? "" : ","}${exportJson(mapFile(row, uploaderNames))}`;
      first = false;
    }
  }
  yield "]";

  yield "}\n";
}
