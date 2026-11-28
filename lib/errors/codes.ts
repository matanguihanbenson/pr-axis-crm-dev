export const ERROR_CODES = [
  "CRM_SMS_PROVIDER_DOWN",
  "CRM_SMS_SEND_FAILED",
  "CRM_SMS_NOT_REGISTERED",
  "CRM_EMAIL_SEND_FAILED",
  "CRM_LOGIN_INVITE_FAILED",
  "CRM_CALENDAR_DISCONNECTED",
  "CRM_STRIPE_DISCONNECTED",
  "CRM_WORKFLOW_FAILED",
  "CRM_WORKFLOW_TIMEOUT",
  "CRM_N8N_NOT_CONFIGURED",
  "CRM_RESEND_NOT_CONFIGURED",
  "CRM_OAUTH_STATE_INVALID",
  "CRM_OAUTH_IDENTITY_MISMATCH",
  "CRM_PROVIDER_UNAVAILABLE",
  "CRM_CONNECTION_NEEDS_RECONNECT",
  "CRM_TENANT_NOT_FOUND",
  "CRM_RATE_LIMITED",
  "CRM_VALIDATION_FAILED",
  "CRM_UNAUTHORIZED",
  "CRM_CONFIG_MISSING",
  "CRM_TENANT_TIMEZONE_REQUIRED",
  "CRM_TENANT_NOT_READY_FOR_REVIEW",
  "CRM_ONBOARDING_COPY_NOT_APPROVED",
  "CRM_GUIDE_NOT_FOUND",
  "CRM_GUIDE_VERSION_NOT_FOUND",
  "CRM_GUIDE_SLUG_TAKEN",
  "CRM_GUIDE_SLUG_LOCKED",
  "CRM_GUIDE_TITLE_REQUIRED",
  "CRM_GUIDE_BODY_REQUIRED",
  "CRM_GUIDE_EXCERPT_REQUIRED",
  "CRM_GUIDE_CATEGORY_REQUIRED",
  "CRM_CONTACT_NOT_FOUND",
  "CRM_MERGE_SAME_CONTACT",
  "CRM_IMPORT_TOO_LARGE",
  "CRM_IMPORT_INVALID",
  "CRM_DELETED_RECORD_NOT_FOUND",
  "CRM_INTEGRATION_NOT_CONNECTED",
  "CRM_USER_NOT_FOUND",
  "CRM_USER_ALREADY_HAS_ROLE",
  "CRM_CANNOT_REMOVE_OWNER",
  "CRM_CANNOT_DEMOTE_LAST_ADMIN",
  "CRM_2FA_NOT_ENABLED",
  "CRM_SESSION_NOT_FOUND",
  "CRM_INVOICE_NOT_FOUND",
  "CRM_INVOICE_ALREADY_PAID",
  "CRM_TICKET_NOT_FOUND",
  "CRM_TICKET_ALREADY_CLOSED",
  "CRM_TICKET_ATTACHMENT_TOO_LARGE",
  "CRM_TICKET_TOO_MANY_ATTACHMENTS",
  "CRM_TICKET_INVALID_FILE_TYPE",
  "CRM_TICKET_TITLE_REQUIRED",
  "CRM_TICKET_DESCRIPTION_REQUIRED",
  "CRM_TICKET_NOT_CLOSED",
  "CRM_TICKET_ALREADY_RATED",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type ErrorSeverity = "info" | "warning" | "error" | "critical";

export type ErrorDefinition = {
  severity: ErrorSeverity;
  /** Plain language for a client. Null means the client never sees this code. */
  messageUser: string | null;
  /** Technical detail for the admin health view. */
  messageAdmin: string;
};

export const ERROR_CATALOG: Record<ErrorCode, ErrorDefinition> = {
  CRM_SMS_PROVIDER_DOWN: {
    severity: "critical",
    messageUser:
      "Texts could not be sent right now because the messaging service is not responding. Your messages are queued and will send when it is back.",
    messageAdmin:
      "The telephony provider did not respond. Check the provider status page and the n8n send node.",
  },
  CRM_SMS_SEND_FAILED: {
    severity: "warning",
    messageUser:
      "A text could not be sent. The usual cause is an invalid or unreachable mobile number. Check the contact's number and try again.",
    messageAdmin:
      "The telephony provider rejected a send. Inspect the provider error code, the destination number and the message id.",
  },
  CRM_SMS_NOT_REGISTERED: {
    severity: "error",
    messageUser:
      "Texts are paused because your business number registration is not approved yet. Sending resumes once it is approved.",
    messageAdmin:
      "A business SMS was attempted from a number whose A2P registration is not approved.",
  },
  CRM_EMAIL_SEND_FAILED: {
    severity: "warning",
    messageUser:
      "An email could not be sent. Check that the contact's email address is correct, then try again.",
    messageAdmin: "Resend rejected an email. Inspect the tenant key, the domain and the recipient.",
  },
  CRM_LOGIN_INVITE_FAILED: {
    severity: "error",
    messageUser: null,
    messageAdmin:
      "Supabase Auth did not send the login invite, so the client was not approved and nothing changed. Auth sends this mail through the project's own SMTP sender, not the tenant's Resend key. On Supabase's built-in sender a project allows 2 Auth emails per hour and delivers only to the project team's addresses, so inviting a client needs custom SMTP in the Supabase Auth settings; with custom SMTP the limit starts at 30 per hour. The provider's status, code and message are in the detail.",
  },
  CRM_CALENDAR_DISCONNECTED: {
    severity: "error",
    messageUser:
      "Your calendar is disconnected, so new bookings are not syncing. Reconnect it in Settings, Calendar.",
    messageAdmin: "The Google Calendar token is expired or revoked for this tenant.",
  },
  CRM_STRIPE_DISCONNECTED: {
    severity: "error",
    messageUser:
      "Your payment connection is disconnected, so payment links cannot be created. Reconnect it in Settings.",
    messageAdmin: "The Stripe connection for this tenant is expired or revoked.",
  },
  CRM_N8N_NOT_CONFIGURED: {
    severity: "error",
    messageUser: null,
    messageAdmin:
      "No n8n address is configured, so the trigger was skipped and the user's action completed. Set the address in System, Settings tab, n8n connection, or set N8N_WEBHOOK_BASE_URL in the server environment.",
  },
  CRM_RESEND_NOT_CONFIGURED: {
    severity: "error",
    messageUser: null,
    messageAdmin:
      "Platform mail was skipped: no Resend key is configured in System, Settings tab, Platform email, and RESEND_API_KEY is not set. The action that triggered the mail completed.",
  },
  CRM_OAUTH_STATE_INVALID: {
    severity: "warning",
    messageUser: "That connection did not complete. Try again.",
    messageAdmin:
      "An OAuth callback carried a state that was missing, expired or already used. Nothing was stored. Check oauth_states and the callback timing.",
  },
  CRM_OAUTH_IDENTITY_MISMATCH: {
    severity: "warning",
    messageUser: "That is not the expected account. Connect the right one and try again.",
    messageAdmin:
      "The provider account returned by the OAuth callback does not match the account expected for this tenant. Nothing was stored.",
  },
  CRM_PROVIDER_UNAVAILABLE: {
    severity: "info",
    messageUser: null,
    messageAdmin:
      "A connection was requested for a provider whose registry status is coming_soon or unavailable. The row's status message explains why.",
  },
  CRM_CONNECTION_NEEDS_RECONNECT: {
    severity: "error",
    messageUser: null,
    messageAdmin:
      "A provider refresh failed or the provider revoked access. The connection is marked needs_reconnect and the owner was notified. Reconnect it in Settings, Connections.",
  },
  CRM_WORKFLOW_FAILED: {
    severity: "error",
    messageUser:
      "An automation did not run. We have been notified and are fixing it. Your leads are not lost.",
    messageAdmin:
      "An n8n workflow execution failed. Inspect the workflow name, the execution id and the failing node.",
  },
  CRM_WORKFLOW_TIMEOUT: {
    severity: "error",
    messageUser:
      "An automation took too long and stopped. We have been notified and are fixing it.",
    messageAdmin: "An n8n workflow did not complete in time. Inspect the execution and the trigger.",
  },
  CRM_TENANT_NOT_FOUND: {
    severity: "error",
    messageUser: null,
    messageAdmin: "A request named a tenant that does not exist. Check the id or slug.",
  },
  CRM_RATE_LIMITED: {
    severity: "warning",
    messageUser: "You are doing that too quickly. Wait a moment and try again.",
    messageAdmin: "A rate limit was hit. Inspect the limiter counters and the caller.",
  },
  CRM_VALIDATION_FAILED: {
    severity: "info",
    messageUser: "Please check the highlighted field and try again.",
    messageAdmin: "Input validation rejected a request. The field-level detail is in the form error.",
  },
  CRM_UNAUTHORIZED: {
    severity: "warning",
    messageUser: "You do not have access to this. If you think this is a mistake, contact pr-axis.",
    messageAdmin: "An authenticated user requested a resource outside their role or tenant.",
  },
  CRM_CONFIG_MISSING: {
    severity: "critical",
    messageUser: null,
    messageAdmin:
      "The app is missing required environment variables. Add NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY to .env.local, then restart the dev server.",
  },
  CRM_TENANT_TIMEZONE_REQUIRED: {
    severity: "error",
    messageUser: null,
    messageAdmin:
      "The database still requires a timezone on tenants, so a client cannot be created with none. Apply supabase/migrations/20261127000006_timezone_optional.sql (drop not null and the default on tenants.timezone), then try again.",
  },
  CRM_TENANT_NOT_READY_FOR_REVIEW: {
    severity: "info",
    messageUser: null,
    messageAdmin:
      "Approve was requested for a tenant that is not in ready_for_review. The client must submit onboarding first.",
  },
  CRM_ONBOARDING_COPY_NOT_APPROVED: {
    severity: "warning",
    messageUser: null,
    messageAdmin:
      "Onboarding message wording is not approved yet, so nothing was sent and the client was not changed. Neither the admin-actions nor the clients-onboarding spec contains approved onboarding link or request-changes wording. Riv must supply the approved subject and body; set ONBOARDING_MESSAGE_COPY in lib/db/onboarding.ts to unblock both sends.",
  },
  CRM_GUIDE_NOT_FOUND: {
    severity: "info",
    messageUser: "This guide is not available. It may have been unpublished or removed.",
    messageAdmin:
      "A guide slug did not match a published guide. Check the slug, the guide status and deleted_at.",
  },
  CRM_GUIDE_VERSION_NOT_FOUND: {
    severity: "error",
    messageUser: null,
    messageAdmin:
      "A guide version was requested that does not belong to this guide. Check guide_versions for the guide id and version_number.",
  },
  CRM_GUIDE_SLUG_TAKEN: {
    severity: "warning",
    messageUser: null,
    messageAdmin:
      "A guide with this slug already exists, including drafts and deleted guides. Choose another slug.",
  },
  CRM_GUIDE_SLUG_LOCKED: {
    severity: "warning",
    messageUser: null,
    messageAdmin:
      "The slug of a published guide was changed. The slug is locked after publishing because the Help centre link, the votes and the views all use it.",
  },
  CRM_GUIDE_TITLE_REQUIRED: {
    severity: "warning",
    messageUser: null,
    messageAdmin: "A guide was saved without a title.",
  },
  CRM_GUIDE_BODY_REQUIRED: {
    severity: "warning",
    messageUser: null,
    messageAdmin: "A guide was saved without a body.",
  },
  CRM_GUIDE_EXCERPT_REQUIRED: {
    severity: "warning",
    messageUser: null,
    messageAdmin: "A guide was saved without an excerpt.",
  },
  CRM_GUIDE_CATEGORY_REQUIRED: {
    severity: "warning",
    messageUser: null,
    messageAdmin: "A guide was saved without a category, or with one outside the eight ticket categories.",
  },
  CRM_CONTACT_NOT_FOUND: {
    severity: "info",
    messageUser: null,
    messageAdmin:
      "The contact id did not match a row for this tenant, including soft-deleted rows. Reload the contact list and pick it again.",
  },
  CRM_MERGE_SAME_CONTACT: {
    severity: "warning",
    messageUser: null,
    messageAdmin:
      "The same contact was chosen as both the primary and the duplicate. Pick two different contacts.",
  },
  CRM_IMPORT_TOO_LARGE: {
    severity: "warning",
    messageUser: null,
    messageAdmin:
      "A contact import held more than 500 rows. Split the file and import it in parts; v1 caps one import at 500 rows.",
  },
  CRM_IMPORT_INVALID: {
    severity: "warning",
    messageUser: null,
    messageAdmin:
      "A contact import could not be read: the file is empty, is not a CSV, or has no mapped name column. Check the header row and the mapping.",
  },
  CRM_DELETED_RECORD_NOT_FOUND: {
    severity: "info",
    messageUser: null,
    messageAdmin:
      "A restore named a record that is not soft-deleted for this tenant. It may already be restored, or it was hard-deleted and cannot come back.",
  },
  CRM_INTEGRATION_NOT_CONNECTED: {
    severity: "info",
    messageUser: null,
    messageAdmin:
      "An integration reset was requested for a connection this tenant does not have a stored credential for. Nothing was cleared.",
  },
  CRM_INVOICE_NOT_FOUND: {
    severity: "warning",
    messageUser: null,
    messageAdmin:
      "The invoice id did not match a row for this tenant. Check invoices.id and its tenant_id, then try again.",
  },
  CRM_INVOICE_ALREADY_PAID: {
    severity: "info",
    messageUser: null,
    messageAdmin:
      "That invoice is already marked paid. Marking it paid again would overwrite the recorded payment method and date, so nothing changed.",
  },
  CRM_USER_NOT_FOUND: {
    severity: "error",
    messageUser: null,
    messageAdmin:
      "The user does not exist, or does not belong to this tenant. Check the profiles row and its tenant_id.",
  },
  CRM_2FA_NOT_ENABLED: {
    severity: "info",
    messageUser: null,
    messageAdmin: "Two-factor authentication was turned off for a user who has no factors enrolled.",
  },
  CRM_USER_ALREADY_HAS_ROLE: {
    severity: "info",
    messageUser: null,
    messageAdmin: "The user already has that role. Choose a different role.",
  },
  CRM_CANNOT_REMOVE_OWNER: {
    severity: "warning",
    messageUser: null,
    messageAdmin:
      "The client_admin is the account owner. Transfer ownership to another user before removing them.",
  },
  CRM_CANNOT_DEMOTE_LAST_ADMIN: {
    severity: "warning",
    messageUser: null,
    messageAdmin:
      "Every tenant needs one client_admin. Promote another user before demoting the owner.",
  },
  CRM_SESSION_NOT_FOUND: {
    severity: "info",
    messageUser: null,
    messageAdmin:
      "The session id did not match a row in auth.sessions, or it belonged to another user. Check the session list again.",
  },
  CRM_TICKET_NOT_FOUND: {
    severity: "info",
    messageUser: "This ticket is not available. It may belong to another account.",
    messageAdmin:
      "The ticket id did not match a row for this tenant. Check support_tickets.id, its tenant_id and the status.",
  },
  CRM_TICKET_ALREADY_CLOSED: {
    severity: "warning",
    messageUser: "This ticket is closed. Reply to it to reopen it first.",
    messageAdmin: "An action that needs an open ticket was run on a Closed ticket.",
  },
  CRM_TICKET_ATTACHMENT_TOO_LARGE: {
    severity: "warning",
    messageUser: "That file is over 10 MB. Compress it or send a smaller screenshot.",
    messageAdmin: "An attachment was rejected because it exceeded the 10 MB per-file limit.",
  },
  CRM_TICKET_TOO_MANY_ATTACHMENTS: {
    severity: "warning",
    messageUser: "You can attach up to 5 files to one message.",
    messageAdmin: "An attachment set was rejected because it held more than 5 files.",
  },
  CRM_TICKET_INVALID_FILE_TYPE: {
    severity: "warning",
    messageUser:
      "That file type is not allowed. Send a PNG, JPG, WebP, GIF, PDF, CSV or TXT file.",
    messageAdmin:
      "An attachment was rejected because its type is outside the allowed image, PDF, CSV and TXT set.",
  },
  CRM_TICKET_TITLE_REQUIRED: {
    severity: "warning",
    messageUser: "Add a title, a short summary of the problem.",
    messageAdmin: "A ticket was submitted without a title.",
  },
  CRM_TICKET_DESCRIPTION_REQUIRED: {
    severity: "warning",
    messageUser: "Describe what happened before submitting the ticket.",
    messageAdmin: "A ticket was submitted without a description.",
  },
  CRM_TICKET_NOT_CLOSED: {
    severity: "warning",
    messageUser: "A ticket can only be rated once it is closed.",
    messageAdmin: "A rating was submitted for a ticket that is not Closed.",
  },
  CRM_TICKET_ALREADY_RATED: {
    severity: "info",
    messageUser: "This ticket already has a rating.",
    messageAdmin: "A rating was submitted for a ticket that already has one.",
  },
};

export function definitionFor(code: ErrorCode): ErrorDefinition {
  return ERROR_CATALOG[code];
}

/** The message a client may see. Never returns an empty string. */
export function userMessage(code: ErrorCode, fallback?: string): string {
  return (
    ERROR_CATALOG[code].messageUser ??
    fallback ??
    "This action needs a pr-axis administrator. Contact pr-axis and we will finish it for you."
  );
}
