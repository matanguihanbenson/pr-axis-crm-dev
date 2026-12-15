import "server-only";

import type { Tenant } from "@/lib/db/types";
import { APP_ORIGIN } from "@/lib/onboarding";
import type { EmailBusinessFacts } from "@/lib/email-templates";

function absoluteLogoUrl(value: string | null): string | null {
  const raw = value?.trim() ?? "";
  if (!raw) return null;
  if (raw.startsWith("data:")) return null;
  if (raw.startsWith("/")) return `${APP_ORIGIN.replace(/\/+$/, "")}${raw}`;
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function emailBusinessFacts(tenant: Tenant): EmailBusinessFacts {
  return {
    name: tenant.business_name,
    phone: tenant.business_phone ?? tenant.contact_phone ?? "",
    email: tenant.contact_email ?? "",
    bookingLink: tenant.booking_link ?? "",
    logoUrl: absoluteLogoUrl(tenant.logo_url),
  };
}
