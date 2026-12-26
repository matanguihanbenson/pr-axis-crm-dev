import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BellRing } from "lucide-react";
import { notFound } from "next/navigation";
import { InvoiceReminderSendButton } from "@/components/client/invoices/InvoiceReminderSendButton";
import { TaskActions } from "@/components/client/tasks/TaskActions";
import { SnoozeRow } from "@/components/client/follow-ups/SnoozeRow";
import { QuoteFollowUpButton } from "@/components/client/quotes/QuoteFollowUpButton";
import { quoteFollowUpPreview } from "@/lib/quotes-words";
import { platformFromAddress } from "@/lib/mail/test-message";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { PanelSkeleton } from "@/components/shared/PanelSkeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { Card } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { getCustomerInvoiceReminderMode } from "@/lib/db/customer-invoice-reminders";
import { listFollowUps } from "@/lib/db/follow-up-nudges";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import {
  FOLLOW_UPS_EMPTY,
  FOLLOW_UPS_TITLES,
  daysLateWords,
  followUpsSummary,
  otherCurrencyLine,
  quietDaysWords,
} from "@/lib/follow-up-nudges";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { taskDueWords } from "@/lib/db/tasks";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Follow-ups" };

const SEE_ALL = "touch-target inline-flex min-h-11 items-center text-xs text-accent hover:underline";

function Group({
  title,
  count,
  seeAll,
  empty,
  children,
}: {
  title: string;
  count: number;
  seeAll: string;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline px-4 py-3">
        <h2 className="min-w-0 text-sm font-semibold text-ink">
          {title} <span className="font-normal tabular-nums text-muted">({count})</span>
        </h2>
        {count > 5 ? (
          <Link href={seeAll} className={SEE_ALL}>
            See all {count}
          </Link>
        ) : null}
      </header>
      {count === 0 ? (
        <p className="px-4 py-3 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-hairline">{children}</ul>
      )}
    </Card>
  );
}

async function Board({ tenantId, canWrite }: { tenantId: string; canWrite: boolean }) {
  const supabase = await getServerSupabase();
  const session = await getClientSession();
  if (!supabase || !session.ok) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId,
          module: "tasks",
        })}
      />
    );
  }
  const timeZone = session.data.tenant.timezone ?? "Asia/Manila";
  const currency = session.data.tenant.currency_code ?? null;
  const mailReady = Boolean(platformFromAddress());
  const today = dateInZone(new Date(), timeZone);
  const [result, reminderMode] = await Promise.all([
    listFollowUps(supabase, tenantId, {
      today,
      timeZone,
      currency,
      userId: session.data.userId,
    }),
    getCustomerInvoiceReminderMode(supabase, tenantId),
  ]);
  const canRemind = canWrite && reminderMode.ok && reminderMode.data !== "off";
  if (!result.ok) {
    return <PanelError failure={await logPageFailure(result.error, { tenantId, module: "tasks" })} />;
  }

  const { invoices, quotes, deals, tasks, totals } = result.data;
  const owedWords = invoiceMoneyWords(totals.owedCents, currency);
  const summary = followUpsSummary({
    invoices: totals.invoiceCount,
    owedWords,
    quotes: totals.quoteCount,
    deals: totals.dealCount,
    tasks: totals.taskCount,
  });
  const other = otherCurrencyLine(totals.otherCurrencies);
  const nothing =
    totals.invoiceCount + totals.quoteCount + totals.dealCount + totals.taskCount === 0;

  if (nothing) {
    return (
      <Card>
        <EmptyState
          headingLevel={2}
          icon={BellRing}
          title={FOLLOW_UPS_EMPTY.page}
          description={FOLLOW_UPS_EMPTY.pageHint}
        />
      </Card>
    );
  }

  return (
    <>
      <p className="text-sm font-medium tabular-nums text-ink">{summary}</p>
      {other ? <p className="text-xs text-muted">{other}</p> : null}

      <Group
        title={FOLLOW_UPS_TITLES.invoices}
        count={totals.invoiceCount}
        seeAll="/invoices"
        empty={FOLLOW_UPS_EMPTY.invoices}
      >
        {invoices.map((invoice) => (
          <SnoozeRow
            key={invoice.id}
            kind="invoice"
            itemId={invoice.id}
            what="invoice"
            canWrite={canWrite}
          >
            <div className="min-w-0">
              <Link
                href={`/invoices/${invoice.id}`}
                className="block truncate text-sm font-medium text-ink hover:underline"
              >
                {invoice.client ?? "No client"} · {invoice.number}
              </Link>
              <p className="truncate text-xs text-muted tabular-nums">
                {invoiceMoneyWords(invoice.owedCents, invoice.currency)} ·{" "}
                {daysLateWords(invoice.daysLate)}
              </p>
              <InvoiceReminderSendButton
                invoiceId={invoice.id}
                canWrite={canWrite}
                canRemind={canRemind}
              contactId={invoice.contactId}
              contactEmail={invoice.contactEmail}
                currency={invoice.currency}
                owedCents={invoice.owedCents}
                timeZone={timeZone}
                variant="row"
              />
            </div>
          </SnoozeRow>
        ))}
      </Group>

      <Group
        title={FOLLOW_UPS_TITLES.quotes}
        count={totals.quoteCount}
        seeAll="/quotes"
        empty={FOLLOW_UPS_EMPTY.quotes}
      >
        {quotes.map((quote) => (
          <SnoozeRow key={quote.id} kind="quote" itemId={quote.id} what="quote" canWrite={canWrite}>
            <Link
              href={`/quotes/${quote.id}`}
              className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-2 hover:underline"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-ink">
                  {quote.client ?? "No client"} · {quote.number}
                </span>
                <span className="block truncate text-xs text-muted tabular-nums">
                  {quote.amountWords} · {quote.waitWords}
                </span>
              </span>
              <span className="text-xs text-accent">Open quote</span>
            </Link>
            {canWrite && mailReady ? (
              <QuoteFollowUpButton
                quoteId={quote.id}
                subject={`Following up on quote ${quote.number} from ${session.data.tenant.business_name}`}
                body={quoteFollowUpPreview({
                  personName: quote.client,
                  number: quote.number,
                  title: quote.number,
                  totalWords: quote.amountWords,
                  waitWords: quote.waitWords,
                })}
              />
            ) : null}
          </SnoozeRow>
        ))}
      </Group>

      <Group
        title={FOLLOW_UPS_TITLES.deals}
        count={totals.dealCount}
        seeAll="/pipeline"
        empty={FOLLOW_UPS_EMPTY.deals}
      >
        {deals.map((deal) => (
          <SnoozeRow key={deal.id} kind="deal" itemId={deal.id} what="deal" canWrite={canWrite}>
            <Link
              href={`/pipeline/${deal.id}`}
              className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-2 hover:underline"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-ink">{deal.name}</span>
                <span className="block truncate text-xs text-muted tabular-nums">
                  {deal.client ?? "No client"}
                  {deal.valueWords ? ` · ${deal.valueWords}` : ""} · {quietDaysWords(deal.quietDays)}
                </span>
              </span>
              <span className="text-xs text-accent">Open deal</span>
            </Link>
          </SnoozeRow>
        ))}
      </Group>

      <Group
        title={FOLLOW_UPS_TITLES.tasks}
        count={totals.taskCount}
        seeAll="/tasks"
        empty={FOLLOW_UPS_EMPTY.tasks}
      >
        {tasks.map((row) => (
          <SnoozeRow key={row.id} kind="task" itemId={row.id} what="task" canWrite={canWrite}>
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <Link
                href={`/tasks/${row.task.id}`}
                className="min-w-0 text-sm font-medium text-ink hover:underline"
              >
                <span className="block truncate">{row.task.title}</span>
                <span className="block truncate text-xs font-normal text-muted">
                  {row.task.project?.name ?? row.task.company?.name ?? row.task.contact?.name ?? "No project"}
                  {" · "}
                  {taskDueWords(row.task, today)}
                </span>
              </Link>
              <TaskActions task={row.task} today={today} owners={[]} canWrite={canWrite} />
            </div>
          </SnoozeRow>
        ))}
      </Group>
    </>
  );
}

export default async function FollowUpsPage() {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "tasks" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "tasks");

  return (
    <>
      <PageHeader
        title="Follow-ups"
        description="What needs you today, in one list."
        info={
          <InfoPopover
            title="Follow-ups"
            label="Follow-ups"
            body="This page gathers the things that need a nudge: invoices past their due day, quotes waiting on a reply, deals quiet for 14 days, and tasks due today or late. Each group shows the five oldest, with a line to the full list. Mark a task done, or send a reminder, right from the row."
          />
        }
      />
      <Suspense fallback={<PanelSkeleton label="Loading follow-ups" />}>
        <Board tenantId={tenant.id} canWrite={can(role, "contacts.write")} />
      </Suspense>
    </>
  );
}
