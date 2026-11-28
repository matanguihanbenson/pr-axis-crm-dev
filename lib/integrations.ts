/** Shared with the Data and Integrations groups, which are client components. */

export type IntegrationId = "google" | "stripe";

/**
 * The integrations the platform stores a per-tenant token for. Facebook,
 * Instagram and WhatsApp are named in the spec but have no per-tenant token in
 * the data model (WhatsApp uses the platform's own number), so they are not
 * listed here and nothing is invented to hold them.
 */
export const TENANT_INTEGRATIONS: ReadonlyArray<{ id: IntegrationId; name: string }> = [
  { id: "google", name: "Google Calendar" },
  { id: "stripe", name: "Stripe" },
];

export type TenantIntegration = {
  id: IntegrationId;
  name: string;
  connected: boolean;
  label: string | null;
};
