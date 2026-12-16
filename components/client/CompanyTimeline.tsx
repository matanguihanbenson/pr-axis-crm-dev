import { ActionStrip, TimelinePanel } from "@/components/shared/TimelinePanel";
import { CompanyLogoControl } from "@/components/client/CompanyLogoControl";
import {
  COMPANY_LINKED_EMPTY,
  COMPANY_TIMELINE_EMPTY,
  COMPANY_TIMELINE_MAX_PAGE,
  type CompanyTimelineData,
} from "@/lib/db/company-timeline";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import type { ActionStripCell, TimelineMoney } from "@/lib/timeline";

function moneyTotals(rows: TimelineMoney[]): string {
  return rows
    .filter((row) => row.cents > 0)
    .map((row) => invoiceMoneyWords(row.cents, row.currency))
    .join(" + ");
}

export function CompanyTimelinePanel({
  data,
  timeZone,
  baseHref,
  canEditLogo,
}: {
  data: CompanyTimelineData;
  timeZone: string;
  baseHref: string;
  canEditLogo: boolean;
}) {
  const { actions } = data;
  const openDealValue = moneyTotals(actions.openDealTotals);
  const openOwed = moneyTotals(actions.openOwed);
  const overdueOwed = moneyTotals(actions.overdueOwed);
  const openInvoiceDetail = `${actions.openInvoiceCount ? (openOwed ? `${openOwed} owed` : "Nothing owed") : "No open invoice"} · ${
    actions.overdueCount ? `${overdueOwed} overdue` : "Nothing overdue"
  }`;
  const openDealDetail = actions.openDealCount
    ? openDealValue
      ? `${openDealValue} in total`
      : "No value set"
    : "Nothing open";

  const cells: ActionStripCell[] = [
    {
      label: "Company",
      value: data.company.name,
      detail: null,
      href: null,
      media: (
        <CompanyLogoControl
          companyId={data.company.id}
          companyName={data.company.name}
          logoUrl={data.company.logoUrl}
          canEdit={canEditLogo}
        />
      ),
    },
    {
      label: "Main contact",
      value: actions.mainContact ? actions.mainContact.name : COMPANY_LINKED_EMPTY.mainContact,
      detail: actions.mainContact ? data.contacts.find((contact) => contact.id === actions.mainContact?.id)?.jobTitle ?? null : null,
      href: actions.mainContact?.href ?? actions.contactsHref,
    },
  ];
  if (data.showDeals) {
    cells.push({
      label: "Open deals",
      value: actions.openDealCount ? `${actions.openDealCount} open` : "No open deals",
      detail: openDealDetail,
      href: actions.dealsHref,
    });
  }
  if (data.showInvoices) {
    cells.push({
      label: "Open invoices",
      value: actions.openInvoiceCount
        ? `${actions.openInvoiceCount} open`
        : "No open invoice",
      detail: openInvoiceDetail,
      href: actions.invoicesHref,
    });
  }

  return (
    <div className="mb-4 grid gap-4">
      <ActionStrip cells={cells} />
      <TimelinePanel
        entries={data.entries}
        hasMore={data.hasMore}
        page={data.page}
        timeZone={timeZone}
        baseHref={baseHref}
        description="Notes, deal moves, quotes, invoices, payments, visits and emails, newest first."
        emptyTitle={COMPANY_TIMELINE_EMPTY}
        maxPage={COMPANY_TIMELINE_MAX_PAGE}
      />
    </div>
  );
}
