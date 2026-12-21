import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { QuoteForm } from "@/components/client/quotes/QuoteForm";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getQuote, listServiceChoices, todayIn } from "@/lib/db/quotes";
import { quoteFormInitial } from "@/lib/quotes-words";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edit quote" };

export default async function EditQuotePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "quotes" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role) || !can(role, "settings.write")) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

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

  const today = todayIn(tenant.timezone ?? "Asia/Manila");
  const [quote, services] = await Promise.all([
    getQuote(supabase, tenant.id, id, today),
    listServiceChoices(supabase, tenant.id),
  ]);
  if (!quote.ok) {
    return (
      <PanelError
        failure={await logPageFailure(quote.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!services.ok) {
    return (
      <PanelError
        failure={await logPageFailure(services.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!quote.data) notFound();
  if (quote.data.status !== "draft") notFound();

  return (
    <>
      <PageHeader
        title="Edit quote"
        backHref={`/quotes/${quote.data.id}`}
        breadcrumbs={[
          { label: "Quotes", href: "/quotes" },
          { label: quote.data.number, href: `/quotes/${quote.data.id}` },
          { label: "Edit quote" },
        ]}
      />
      <QuoteForm
        services={services.data}
        currency={tenant.currency_code ?? null}
        initial={quoteFormInitial(quote.data)}
      />
    </>
  );
}
