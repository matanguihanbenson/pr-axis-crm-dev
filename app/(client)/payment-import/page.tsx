import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody } from "@/components/ui/Card";
import { PaymentImportForm } from "@/components/client/payment-import/PaymentImportForm";
import { canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listOpenInvoicesForImport } from "@/lib/db/payment-import";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { PAYMENT_IMPORT } from "@/lib/payment-import";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Import payments" };

export default async function PaymentImportPage() {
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

  if (!canSeeMoney(role)) {
    return (
      <>
        <PageHeader title={PAYMENT_IMPORT.title} description={PAYMENT_IMPORT.description} />
        <Card>
          <CardBody>
            <p className="text-sm text-muted">{PAYMENT_IMPORT.noMoney}</p>
          </CardBody>
        </Card>
      </>
    );
  }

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

  const invoices = await listOpenInvoicesForImport(
    supabase,
    tenant.id,
    tenant.currency_code ?? "USD",
  );
  if (!invoices.ok) {
    return (
      <PanelError
        failure={await logPageFailure(invoices.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }

  return (
    <>
      <PageHeader title={PAYMENT_IMPORT.title} description={PAYMENT_IMPORT.description} />
      <PaymentImportForm
        invoices={invoices.data}
        currency={tenant.currency_code ?? "USD"}
      />
    </>
  );
}
