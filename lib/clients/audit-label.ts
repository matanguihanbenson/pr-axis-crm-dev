import type { AuditEntry } from "@/lib/db/types";
import { getModule } from "@/lib/modules";

const ACTIONS: Record<string, string> = {
  "tenant.created": "Client created",
  "tenant.settings_updated": "Settings updated",
  "tenant.credential_set": "Credential saved",
  "tenant.paused": "Client paused",
  "tenant.resumed": "Client resumed",
  "tenant.offboarded": "Client offboarded",
  "tenant.restored": "Client restored",
  "tenant.note_added": "Note added",
  "tenant.note_deleted": "Note deleted",
  "admin.accessed_tenant": "Client account opened",
  "admin.exported_clients": "Client list exported",
  "health.resolved": "Error marked resolved",
  "contact.deleted": "Contact deleted",
  "contact.restored": "Contact restored",
  "contact.merged": "Contacts merged",
  "contact.imported": "Contacts imported",
  "tenant.contacts_imported": "Contacts imported",
  "tenant.customer_deleted": "Customer data deleted",
  "tenant.data_reset": "Client data reset",
  "tenant.record_restored": "Record restored",
  "tenant.onboarding_reset": "Onboarding reset",
  "tenant.onboarding_completed_by_admin": "Onboarding completed for the client",
  "admin.booking_page_tested": "Booking page tested",
  "admin.invoice_copy_sent": "Invoice copy sent",
  "admin.billing_portal_sent": "Billing portal link sent",
  "admin.invoice_marked_paid": "Invoice marked as paid",
  "admin.plan_changed": "Plan changed",
  "admin.client_messaged": "Message sent to the client",
  "n8n_base_url_changed": "n8n address changed",
  "n8n_writeback_key_changed": "n8n write-back key changed",
  "n8n_writeback_key_copied": "n8n write-back key copied",
  "resend_api_key_changed": "Resend key changed",
};

/** Plain words for an audit action, with the module name when there is one. */
export function auditActionLabel(entry: AuditEntry): string {
  if (entry.action === "module.enabled" || entry.action === "module.disabled") {
    const moduleId = typeof entry.detail.moduleId === "string" ? entry.detail.moduleId : "";
    const name = getModule(moduleId)?.name ?? moduleId;
    return `Module ${name} ${entry.action === "module.enabled" ? "enabled" : "disabled"}`;
  }
  return ACTIONS[entry.action] ?? entry.action;
}
