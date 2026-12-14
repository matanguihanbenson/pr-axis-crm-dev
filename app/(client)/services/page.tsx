import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ServicesContent } from "@/components/client/services/ServicesContent";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getServicesPage } from "@/lib/db/services";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Services" };

export default async function ServicesPage() {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "services" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "services");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "services",
        })}
      />
    );
  }

  const content = await getServicesPage(supabase, tenant.id);
  if (!content.ok) {
    return (
      <PanelError
        failure={await logPageFailure(content.error, { tenantId: tenant.id, module: "services" })}
      />
    );
  }

  return (
    <>
      <PageHeader
        title="Services"
        description="What you sell, what it costs and what it earned."
      />
      <ServicesContent
        rows={content.data.rows}
        band={content.data.band}
        mostBooked={content.data.mostBooked}
        currency={content.data.currency}
        canWrite={can(role, "settings.write")}
      />
    </>
  );
}
