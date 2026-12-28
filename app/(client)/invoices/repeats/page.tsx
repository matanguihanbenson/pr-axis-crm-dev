import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { RepeatSchedules } from "@/components/client/invoices/RepeatSchedules";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { can, isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import {
  listCustomerInvoiceRepeats,
  listRepeatLastRuns,
  type CustomerInvoiceRepeatRun,
} from "@/lib/db/customer-invoice-repeats";
import { todayIn } from "@/lib/db/quotes";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { INVOICE_REPEAT } from "@/lib/invoice-repeats";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Repeats" };

/** The one place every invoice repeat is listed, with its next copy and a switch. */
export default async function InvoiceRepeatsPage() {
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

  const repeats = await listCustomerInvoiceRepeats(supabase, tenant.id);
  if (!repeats.ok) {
    return (
      <PanelError
        failure={await logPageFailure(repeats.error, {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }

  const lastRuns = await listRepeatLastRuns(
    supabase,
    tenant.id,
    repeats.data.map((repeat) => repeat.id),
  );
  const lastRunByRepeat: Record<string, CustomerInvoiceRepeatRun> = {};
  if (lastRuns.ok) {
    for (const run of lastRuns.data) {
      if (!lastRunByRepeat[run.repeatId]) lastRunByRepeat[run.repeatId] = run;
    }
  }
  const today = todayIn(tenant.timezone ?? "Asia/Manila");
  const canWrite = can(role, "settings.write");

  return (
    <>
      <PageHeader
        title={INVOICE_REPEAT.listTitle}
        description={INVOICE_REPEAT.listDescription}
        actions={
          <Button href="/invoices" variant="secondary" size="sm">
            Invoices
          </Button>
        }
      />
      <Card>
        <CardHeader title={INVOICE_REPEAT.listTitle} />
        <CardBody className="border-t border-hairline">
          <RepeatSchedules
            repeats={repeats.data}
            lastRuns={lastRunByRepeat}
            today={today}
            canWrite={canWrite}
          />
        </CardBody>
      </Card>
    </>
  );
}
