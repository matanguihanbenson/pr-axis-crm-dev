import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { getClientSession, getEnabledFeatureKeys } from "@/lib/auth/session";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { featureKey } from "@/lib/modules";
import { dateInZone } from "@/lib/booking";
import { getReportsComingUp } from "@/lib/db/reports-coming-up";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import {
  COMING_UP,
  comingUpPageRows,
} from "@/lib/reports-coming-up";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils/money";

export const metadata: Metadata = { title: COMING_UP.pageTitle };

export default async function ComingUpPage() {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "reports" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role) || !canSeeMoney(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "reports",
        })}
      />
    );
  }

  const today = dateInZone(new Date(), tenant.timezone ?? "Asia/Manila");
  const features = await getEnabledFeatureKeys(tenant.id);
  const invoicesOn = features.includes(featureKey("core_crm", "quotes"));
  const currency = tenant.currency_code ?? null;
  const result = await getReportsComingUp(supabase, tenant.id, {
    today,
    currency,
    invoices: invoicesOn,
    repeats: invoicesOn,
    bills: features.includes(featureKey("expenses", "expenses")),
  });
  if (!result.ok) {
    return (
      <PanelError
        failure={await logPageFailure(result.error, { tenantId: tenant.id, module: "reports" })}
      />
    );
  }

  const { facts, sentence } = result.data;
  const rows = comingUpPageRows(facts, currency);
  return (
    <>
      <PageHeader title={COMING_UP.pageTitle} description={COMING_UP.pageDescription} />
      <Card>
        <CardHeader title={COMING_UP.pageTitle} icon={<CalendarClock className="size-4" aria-hidden />} />
        <CardBody className="border-t border-hairline">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <section id="in" className="scroll-mt-24">
              <p className="text-lg font-semibold tabular-nums text-ink">
                {formatMoney(facts.in.cents / 100, currency)}
              </p>
              <p className="text-xs text-muted">{COMING_UP.side.in}</p>
            </section>
            <section id="out" className="scroll-mt-24">
              <p className="text-lg font-semibold tabular-nums text-ink">
                {formatMoney(facts.out.cents / 100, currency)}
              </p>
              <p className="text-xs text-muted">{COMING_UP.side.out}</p>
            </section>
          </div>
          <p className="mt-3 text-sm text-ink">{sentence}</p>
          {rows.length === 0 ? (
            <div className="mt-4 border-t border-hairline pt-4">
              <EmptyState compact icon={CalendarClock} title={COMING_UP.empty} />
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-hairline border-t border-hairline">
              {rows.map((line) => (
                <li
                  key={`${line.side}-${line.name}-${line.day}-${line.amount}`}
                  className="flex min-h-11 min-w-0 items-center gap-2 py-2 text-sm"
                >
                  <span className="min-w-0 truncate text-ink">
                    {line.day} · {line.name}
                  </span>
                  <span className="ml-auto shrink-0 tabular-nums text-muted">
                    {line.amount} · {line.side}
                    {line.late ? ` · ${line.late}` : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {facts.leftOut ? <p className="mt-3 text-xs text-muted">{facts.leftOut}</p> : null}
        </CardBody>
      </Card>
    </>
  );
}
