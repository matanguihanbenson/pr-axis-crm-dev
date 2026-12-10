import type { Tenant } from "@/lib/db/types";
import type { StepperTenantDefaults } from "@/lib/onboarding-flow";

export function stepperDefaults(tenant: Tenant, email: string): StepperTenantDefaults {
  const services = Array.isArray(tenant.services)
    ? tenant.services
        .filter((service): service is string => typeof service === "string")
        .map((service) => service.trim())
        .filter((service) => service !== "")
    : [];

  return {
    businessName: tenant.business_name,
    slug: tenant.slug,
    businessAddress: tenant.business_address ?? "",
    timezone: tenant.timezone ?? "",
    businessPhone: tenant.business_phone ?? "",
    contactEmail: tenant.contact_email ?? email,
    contactName: tenant.contact_name ?? "",
    logoUrl: tenant.logo_url ?? "",
    brandColor: tenant.brand_color ?? "",
    messageName: tenant.message_name ?? "",
    services,
  };
}
