import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { listQuotes, todayIn } from "@/lib/db/quotes";
import { QUOTE_EMPTY } from "@/lib/quotes-words";
import { quoteTotalWords, validUntilWords } from "@/lib/quotes-words";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Quotes" };

export default async function QuotesPage() {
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

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const quotes = await listQuotes(supabase, tenant.id, todayIn(timeZone));
  if (!quotes.ok) {
    return (
      <PanelError
        failure={await logPageFailure(quotes.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }

  const currency = tenant.currency_code ?? null;
  const canWrite = can(role, "settings.write");

  return (
    <>
      <PageHeader
        title="Quotes"
        description="What you have priced, and where each quote stands."
      />

      <Card>
        <CardHeader
          title="Your quotes"
          description="Newest first. Open one to read it as the customer will."
          action={
            canWrite ? (
              <Button href="/quotes/new" variant="primary" size="sm">
                New quote
              </Button>
            ) : null
          }
        />
        <CardBody className="border-t border-hairline">
          {quotes.data.length === 0 ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">{QUOTE_EMPTY.list}</p>
              {canWrite ? (
                <Button href="/quotes/new" variant="primary">
                  New quote
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm">
                <thead>
                  <tr className="border-b border-hairline text-left text-xs text-muted">
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Title
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Person
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Total
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Status
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Valid until
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {quotes.data.map((quote) => (
                    <tr key={quote.id}>
                      <td className="py-2.5 pr-3">
                        <Link
                          href={`/quotes/${quote.id}`}
                          className="block break-words font-medium text-ink underline-offset-2 hover:underline"
                        >
                          {quote.title}
                        </Link>
                        <span className="block text-xs text-muted">{quote.number}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-muted">{quote.contactName ?? "No person"}</td>
                      <td className="py-2.5 pr-3 text-ink">
                        {quoteTotalWords(quote.totalCents, currency)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge tone={quote.status === "accepted" ? "ok" : "neutral"}>
                          {quote.statusWords}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 text-muted">
                        {quote.validUntil ? validUntilWords(quote.validUntil) : "No end date"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </>
  );
}
