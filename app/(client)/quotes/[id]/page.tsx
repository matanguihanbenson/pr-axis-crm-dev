import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { QuoteStatusButtons } from "@/components/client/quotes/QuoteStatusButtons";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getQuote } from "@/lib/db/quotes";
import { QUOTE_EMPTY, quantityWords, quotePriceWords, quoteTotalWords, validUntilWords } from "@/lib/quotes-words";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Quote" };

export default async function QuoteDetailPage({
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
  if (!isClientRole(role)) notFound();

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

  const quote = await getQuote(supabase, tenant.id, id);
  if (!quote.ok) {
    return (
      <PanelError
        failure={await logPageFailure(quote.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!quote.data) notFound();

  const data = quote.data;
  const currency = tenant.currency_code ?? null;

  return (
    <>
      <PageHeader
        title={data.title}
        description={`${data.number} · ${data.statusWords}`}
        backHref="/quotes"
        breadcrumbs={[{ label: "Quotes", href: "/quotes" }, { label: data.number }]}
      />

      <div className="space-y-4">
        <Card>
          <CardHeader
            title={tenant.business_name}
            description="This is what your customer reads."
            action={
              <Badge tone={data.status === "accepted" ? "ok" : "neutral"}>{data.statusWords}</Badge>
            }
          />
          <CardBody className="space-y-4 border-t border-hairline">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-ink">{data.contactName ?? "No person"}</p>
                <p className="text-xs text-muted">{data.number}</p>
              </div>
              <p className="text-xs text-muted">{validUntilWords(data.validUntil)}</p>
            </div>

            {data.lines.length === 0 ? (
              <p className="text-sm text-muted">{QUOTE_EMPTY.lines}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-sm">
                  <thead>
                    <tr className="border-b border-hairline text-left text-xs text-muted">
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Work
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">
                        Quantity
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">
                        Unit price
                      </th>
                      <th scope="col" className="py-2 text-right font-medium">
                        Line total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {data.lines.map((line) => (
                      <tr key={line.id}>
                        <td className="py-2.5 pr-3 text-ink">{line.description}</td>
                        <td className="py-2.5 pr-3 text-right text-muted">
                          {quantityWords(line.quantity)}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-muted">
                          {quotePriceWords(line.unitPriceCents, currency)}
                        </td>
                        <td className="py-2.5 text-right text-ink">
                          {quotePriceWords(line.lineTotalCents, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-hairline pt-3">
              <p className="text-sm font-medium text-ink">Total</p>
              <p className="text-base font-semibold text-ink">
                {quoteTotalWords(data.totalCents, currency)}
              </p>
            </div>

            {data.note ? <p className="text-sm text-muted">{data.note}</p> : null}
            {data.serviceName ? (
              <p className="text-xs text-muted">Service: {data.serviceName}</p>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Where this quote stands"
            description="A press writes the status and the day it changed."
          />
          <CardBody className="border-t border-hairline">
            <QuoteStatusButtons
              quoteId={data.id}
              status={data.status}
              canWrite={can(role, "settings.write")}
            />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
