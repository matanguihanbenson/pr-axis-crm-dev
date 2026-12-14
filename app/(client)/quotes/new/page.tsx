import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuoteForm } from "@/components/client/quotes/QuoteForm";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { listServiceChoices } from "@/lib/db/quotes";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "New quote" };

export default async function NewQuotePage() {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "quotes" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }

  const services = await listServiceChoices(supabase, tenant.id);
  if (!services.ok) {
    return (
      <PanelError
        failure={await logPageFailure(services.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }

  return (
    <>
      <PageHeader
        title="New quote"
        description="Pick the person, add the lines, and save it as a draft."
        backHref="/quotes"
        breadcrumbs={[{ label: "Quotes", href: "/quotes" }, { label: "New quote" }]}
      />
      <QuoteForm services={services.data} currency={tenant.currency_code ?? null} />
    </>
  );
}
