import { BusinessLogo } from "@/components/shared/BusinessLogo";
import {
  CLIENT_DOCUMENTS_ANCHOR,
  CLIENT_PAGE,
  formatDay,
  stillToPayLine,
  type ClientPageView,
} from "@/lib/client-page";
import { formatMoney } from "@/lib/utils/money";

function Section({
  id,
  title,
  empty,
  count,
  children,
}: {
  id?: string;
  title: string;
  empty: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="mt-6 border-t border-hairline pt-4">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      {count === 0 ? (
        <p className="mt-1 text-muted">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-hairline">{children}</ul>
      )}
    </section>
  );
}

function Line({
  href,
  children,
}: {
  href: string | null;
  children: React.ReactNode;
}) {
  if (!href) {
    return <div className="flex min-h-11 items-center py-2">{children}</div>;
  }
  return (
    <a
      href={href}
      className="flex min-h-11 items-center py-2 underline decoration-hairline underline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {children}
    </a>
  );
}

/**
 * Everything one customer still owes and has open, in one plain list. It shows
 * the business, the quotes and invoices with their numbers and money, and the
 * open projects. Nothing else: no notes, no activity, no team, no files.
 */
export function ClientPageView({ page }: { page: ClientPageView }) {
  const documents = page.documents ?? {
    rows: [],
    page: 1,
    total: 0,
    hasMore: false,
    nextHref: null,
  };

  return (
    <div className="w-full">
      <BusinessLogo logoUrl={page.logoUrl} businessName={page.businessName} />
      <h1 className="break-words text-xl font-semibold text-ink">{page.businessName}</h1>
      <p className="mt-1 text-muted">
        {page.personName ? `Everything for ${page.personName}.` : "Everything for you."}
      </p>

      <p className="mt-4 border-t border-hairline pt-4 font-medium text-ink">
        {stillToPayLine(page.stillToPayCents, page.currency)}
      </p>

      <Section title={CLIENT_PAGE.quotes} empty={CLIENT_PAGE.noQuotes} count={page.quotes.length}>
        {page.quotes.map((quote) => (
          <li key={quote.id}>
            <Line href={quote.href}>
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="block font-medium text-ink">{quote.number}</span>
                <span className="block text-xs text-muted">{formatDay(quote.date, page.timeZone)}</span>
              </span>
              <span className="ml-3 shrink-0 tabular-nums text-ink">
                {formatMoney(quote.totalCents / 100, page.currency)}
              </span>
            </Line>
          </li>
        ))}
      </Section>

      <Section
        title={CLIENT_PAGE.invoices}
        empty={CLIENT_PAGE.noInvoices}
        count={page.invoices.length}
      >
        {page.invoices.map((invoice) => (
          <li key={invoice.id}>
            <Line href={invoice.href}>
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="block font-medium text-ink">{invoice.number}</span>
                <span className="block text-xs text-muted">
                  {formatDay(invoice.date, page.timeZone)}
                </span>
                <span className="mt-1 block text-xs text-muted">
                  {CLIENT_PAGE.total} {formatMoney(invoice.totalCents / 100, page.currency)} ·{" "}
                  {CLIENT_PAGE.paid} {formatMoney(invoice.paidCents / 100, page.currency)} ·{" "}
                  {CLIENT_PAGE.owed} {formatMoney(invoice.owedCents / 100, page.currency)}
                </span>
              </span>
            </Line>
          </li>
        ))}
      </Section>

      <Section
        title={CLIENT_PAGE.projects}
        empty={CLIENT_PAGE.noProjects}
        count={page.projects.length}
      >
        {page.projects.map((project) => (
          <li key={project.id}>
            <Line href={null}>
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="block font-medium text-ink">{project.name}</span>
                <span className="block text-xs text-muted">
                  {project.stageWords}
                  {project.date ? ` · ${formatDay(project.date, page.timeZone)}` : ""}
                </span>
              </span>
            </Line>
          </li>
        ))}
      </Section>

      <Section
        id={CLIENT_DOCUMENTS_ANCHOR}
        title={CLIENT_PAGE.documentsTitle}
        empty={CLIENT_PAGE.documentsEmpty}
        count={documents.rows.length}
      >
        {documents.rows.map((document) => (
          <li key={`${document.kind}-${document.id}`}>
            <Line href={document.href}>
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-medium text-ink">{document.number}</span>
                  <span className="text-xs text-muted">{document.stateWords}</span>
                </span>
                <span className="block text-xs text-muted">{document.dateWords}</span>
              </span>
              <span className="ml-3 shrink-0 tabular-nums text-ink">
                {formatMoney(document.amountCents / 100, page.currency)}
              </span>
            </Line>
          </li>
        ))}
      </Section>

      {documents.hasMore && documents.nextHref ? (
        <div className="mt-2">
          <a
            href={documents.nextHref}
            className="inline-flex min-h-11 items-center text-sm font-medium text-ink underline decoration-hairline underline-offset-2 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {CLIENT_PAGE.showMore}
          </a>
        </div>
      ) : null}
    </div>
  );
}

export function ClientPageUnavailable() {
  return (
    <div className="w-full">
      <p className="text-muted">{CLIENT_PAGE.unavailable}</p>
    </div>
  );
}
