import type { MeetingMethod } from "@/lib/booking";
import type { ModeId, ThemeId } from "@/lib/themes";

export type TenantStatus =
  | "onboarding"
  | "ready_for_review"
  | "active"
  | "paused"
  | "offboarded";
export type TenantPlan = "starter" | "crm_system" | "full_automate";
export type TelephonyProvider = "plivo" | "twilio";
export type A2pStatus = "pending" | "approved" | "rejected" | "not_required";
export type TenantTheme = ThemeId;
export type TenantMode = ModeId;
export type Role = "client_admin" | "client_user" | "praxis_admin";
export type LeadSource = "form" | "webchat" | "missed_call" | "email" | "manual" | "import";
export type MessageChannel = "sms" | "email";
export type MessageDirection = "outbound" | "inbound";
export type MessageStatus = "queued" | "sent" | "delivered" | "failed" | "bounced";
export type AppointmentStatus = "booked" | "confirmed" | "completed" | "no_show" | "cancelled";
export type WorkflowStatus = "ok" | "skipped" | "failed";

export type Tenant = {
  booking_token?: string | null;
  id: string;
  slug: string;
  business_name: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  notify_email: string | null;
  notify_phone: string | null;
  email_sender_name: string | null;
  email_reply_to: string | null;
  email_signature: string | null;
  booking_link: string | null;
  review_link: string | null;
  review_token: string;
  preview_enabled: boolean;
  preview_token: string;
  preview_expires_at: string | null;
  business_address: string | null;
  business_phone: string | null;
  message_name: string | null;
  business_hours: Record<string, unknown> | null;
  booking_slot_minutes: number;
  booking_max_per_hour: number | null;
  booking_max_per_day: number | null;
  booking_window_start: string | null;
  booking_window_end: string | null;
  booking_meeting_methods: unknown;
  booking_availability?: unknown;
  booking_buffer_minutes?: number | null;
  booking_min_notice_minutes?: number | null;
  booking_days_off?: unknown;
  work_word: "visit" | "session" | "call" | "project" | "booking";
  booking_intro: string;
  services: unknown[];
  logo_url: string | null;
  payment_instructions: string | null;
  brand_color: string | null;
  theme: TenantTheme;
  mode: TenantMode;
  currency_code: string | null;
  /** What one logged hour is worth, in the business currency. Null is no rate. */
  hourly_rate_cents: number | null;
  timezone: string | null;
  status: TenantStatus;
  plan: TenantPlan;
  plan_period_end?: string | null;
  scheduled_plan?: TenantPlan | null;
  scheduled_plan_at?: string | null;
  provider: TelephonyProvider;
  provider_account_id: string | null;
  phone_number: string | null;
  a2p_status: A2pStatus;
  workflows_paused: boolean;
  workflow_switches?: Record<string, boolean> | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type Profile = {
  id: string;
  tenant_id: string | null;
  active_tenant_id: string | null;
  email: string;
  full_name: string | null;
  phone: string | null;
  notification_preferences: Record<string, string[]> | null;
  role: Role;
  closed_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type TenantModuleRow = {
  id: string;
  tenant_id: string;
  module_id: string;
  enabled: boolean;
  config: Record<string, unknown>;
  enabled_at: string | null;
  enabled_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Contact = {
  id: string;
  tenant_id: string;
  name: string;
  /** This client's own hourly rate. Null follows the business rate. */
  hourly_rate_cents: number | null;
  phone: string | null;
  email: string | null;
  source: LeadSource;
  lifecycle: "lead" | "later" | "won" | "lost";
  won_at: string | null;
  lost_at: string | null;
  lost_reason: string | null;
  later_until: string | null;
  company_id: string | null;
  tags: string[];
  custom_fields: Record<string, unknown>;
  last_activity_at: string | null;
  replied: boolean;
  booked: boolean;
  no_show: boolean;
  job_done: boolean;
  review_left: boolean;
  review_link_sent_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  archived_at: string | null;
};

export type PipelineStage = {
  id: string;
  tenant_id: string;
  pipeline_id: string;
  name: string;
  position: number;
  is_won: boolean;
  is_lost: boolean;
  color: string | null;
  created_at: string;
  updated_at: string;
};

export type Pipeline = {
  id: string;
  tenant_id: string;
  name: string;
  position: number;
  is_default: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Company = {
  id: string;
  tenant_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  notes: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Opportunity = {
  next_action: string | null;
  action_due: string | null;
  action_owner: string | null;
  last_follow_up_outcome: string | null;
  id: string;
  tenant_id: string;
  pipeline_id: string;
  stage_id: string;
  contact_id: string;
  title: string;
  value_amount: number | null;
  value_currency_code: string | null;
  value_original_amount: number | null;
  value_original_currency: string | null;
  value_exchange_rate: number | null;
  value_rate_source: string | null;
  value_converted_at: string | null;
  tags: string[];
  expected_close_date: string | null;
  notes: string | null;
  position: number;
  closed_at: string | null;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type OpportunityContact = Pick<
  Contact,
  | "id"
  | "name"
  | "phone"
  | "email"
  | "source"
  | "last_activity_at"
  | "replied"
  | "booked"
  | "no_show"
  | "job_done"
  | "review_left"
  | "deleted_at"
> & {
  company: Pick<Company, "id" | "name" | "archived_at"> | null;
};

export type CardMoneyOwed = {
  owedCents: number;
  currency: string | null;
  oldestDaysLate: number | null;
};

export type OpportunityCard = Opportunity & {
  contact: OpportunityContact;
  message_count: number;
  next_appointment: string | null;
  /** Board-only facts for the card's client, filled by the board reader. */
  money_owed?: CardMoneyOwed | null;
};

export type Message = {
  id: string;
  tenant_id: string;
  contact_id: string | null;
  channel: MessageChannel;
  direction: MessageDirection;
  body: string;
  subject: string | null;
  status: MessageStatus;
  provider_message_id: string | null;
  provider_error: string | null;
  workflow: string | null;
  is_test: boolean;
  resent_from: string | null;
  sent_at: string | null;
  created_at: string;
};

export type Appointment = {
  id: string;
  tenant_id: string;
  contact_id: string | null;
  title: string;
  starts_at: string | null;
  ends_at: string | null;
  booking_date: string | null;
  /** The method as it was offered at booking time, or null for older rows. */
  meeting_method: MeetingMethod | null;
  /** The service the visit was for, or null when none was chosen. */
  service_id: string | null;
  /** The person who serves the visit, or null when nobody is named. */
  staff_user_id: string | null;
  /** The name at the time it was set, kept after the person is removed. */
  staff_name: string | null;
  status: AppointmentStatus;
  is_test: boolean;
  calendar_event_id: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkflowRun = {
  id: string;
  tenant_id: string;
  contact_id: string | null;
  workflow: string;
  event: string;
  channel: MessageChannel | null;
  status: WorkflowStatus;
  detail: Record<string, unknown>;
  n8n_execution_id: string | null;
  created_at: string;
};

export type HealthEvent = {
  id: string;
  tenant_id: string | null;
  code: string;
  module: string | null;
  workflow: string | null;
  severity: "info" | "warning" | "error" | "critical";
  message: string;
  detail: Record<string, unknown>;
  first_seen_at: string;
  last_seen_at: string;
  occurrences: number;
  resolved_at: string | null;
  resolved_by: string | null;
  created_at: string;
};

export type Heartbeat = {
  id: string;
  tenant_id: string;
  date: string;
  leads_processed: number;
  messages_sent: number;
  messages_failed: number;
  workflows_run: number;
  errors: number;
  received_at: string;
};

export type AuditEntry = {
  id: string;
  tenant_id: string | null;
  actor_id: string;
  actor_role: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  detail: Record<string, unknown>;
  created_at: string;
};
