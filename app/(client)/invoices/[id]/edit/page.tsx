import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { InvoiceEditor } from "@/components/client/invoices/InvoiceEditor";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { readInvoiceDraft } from "@/lib/db/invoice-edit";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edit invoice" };

export default async function EditInvoicePage({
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

  const draft = await readInvoiceDraft(supabase, tenant.id, id);
  if (!draft.ok) {
    return (
      <PanelError
        failure={await logPageFailure(draft.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!draft.data || draft.data.state !== "draft") notFound();

  return (
    <>
      <PageHeader
        title="Edit invoice"
        backHref={`/invoices/${draft.data.id}`}
        breadcrumbs={[
          { label: "Invoices", href: "/invoices" },
          { label: draft.data.number, href: `/invoices/${draft.data.id}` },
          { label: "Edit invoice" },
        ]}
      />
      <InvoiceEditor draft={draft.data} currency={draft.data.currency} />
    </>
  );
}
