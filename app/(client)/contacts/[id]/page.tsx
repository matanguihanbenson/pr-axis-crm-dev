import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActivityFeed } from "@/components/shared/ActivityFeed";
import { activityCursorParam } from "@/lib/activity-cursor";
import { featureKey } from "@/lib/modules";
import { ContactDetailActions } from "@/components/client/ContactDetailActions";
import { ContactClientLink } from "@/components/client/contacts/ContactClientLink";
import { ContactFields } from "@/components/client/ContactFields";
import { ContactIdentityCard } from "@/components/client/ContactIdentityCard";
import { ContactPageBlocks } from "@/components/client/ContactPageBlocks";
import { ContactTabs } from "@/components/client/ContactTabs";
import { ContactVisits } from "@/components/client/ContactVisits";
import { ContactMoneyCard } from "@/components/client/contacts/ContactMoneyCard";
import { ContactMoneyWithCard } from "@/components/client/contacts/ContactMoneyWithCard";
import { ContactOpenCard } from "@/components/client/contacts/ContactOpenCard";
import { ContactTimeCard } from "@/components/client/contacts/ContactTimeCard";
import { ContactWithPerson } from "@/components/client/contacts/ContactWithPerson";
import { ContactWorkSummary } from "@/components/client/contacts/ContactWorkSummary";
import { RecordFiles } from "@/components/client/files/RecordFiles";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, canSeeMoney } from "@/lib/auth/roles";
import { getClientSession, getEnabledFeatureKeys, getEnabledModuleIds } from "@/lib/auth/session";
import { clientPageLink } from "@/lib/client-page";
import { getClientPageToken } from "@/lib/db/client-page";
import { contactMoneyPage } from "@/lib/contact-money";
import { contactTimePage } from "@/lib/contact-time";
import { contactWithPersonFilter, contactWithPersonPageNumber } from "@/lib/contact-with-person";
import { getContactPage } from "@/lib/db/contact-page";
import { getContactMoney } from "@/lib/db/contact-money";
import { getContactMoneyWith } from "@/lib/db/contact-money-with";
import { getOpenChase } from "@/lib/db/open-chase";
import { getCustomerInvoiceReminderMode } from "@/lib/db/customer-invoice-reminders";
import { getContactTimePage } from "@/lib/db/contact-time";
import { getContactWorkSummary } from "@/lib/db/contact-work";
import { getContactTimelinePage } from "@/lib/db/contact-timeline";
import { listCustomerInvoiceRepeats } from "@/lib/db/customer-invoice-repeats";
import { todayIn } from "@/lib/db/quotes";
import { listProjectsForContact } from "@/lib/db/projects";
import { getProjectTimeTotals } from "@/lib/db/time-entries";
import { contactTabs, getContactVisits } from "@/lib/db/contact-visits";
import { WORK_TAB_KEY } from "@/lib/visit-words";
import { readRecordFields } from "@/lib/db/custom-fields";
import { getCompany } from "@/lib/db/companies";
import { findSamePersonPeers, getContact, getContactTimeline } from "@/lib/db/contacts";
import { isFileStorageConfigured } from "@/lib/file-storage";
import { listRecordFiles } from "@/lib/db/record-files";
import { getServerSupabase } from "@/lib/supabase/server";
import { weekStartDate } from "@/lib/time-entries";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    tab?: string;
    before?: string;
    after?: string;
    tl?: string;
    kind?: string;
    timePage?: string;
    moneyPage?: string;
  }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError
        ? session.error
        : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "contacts" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");
  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <ErrorBox
        error={{ code: "CRM_CONFIG_MISSING" }}
        showCode={role === "praxis_admin"}
      />
    );
  }

  const { id } = await params;
  const tenantId = tenant.id;
  const [enabled, features, options] = await Promise.all([
    getEnabledModuleIds(tenantId), getEnabledFeatureKeys(tenantId), searchParams,
  ]);
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const hasMessages = features.includes(featureKey("instant_reply", "messages"));
  const hasPipeline = features.includes(featureKey("core_crm", "pipeline"));
  const hasCalendar = features.includes(featureKey("appointment", "calendar"));
  const hasProjects = features.includes(featureKey("core_crm", "projects"));
  const hasQuotes = features.includes(featureKey("core_crm", "quotes"));
  const hasTasks = features.includes(featureKey("core_crm", "tasks"));
  const tabs = [...contactTabs(hasCalendar, tenant.work_word), { key: "activity", label: "Activity" }];
  const active = tabs.find((tab) => tab.key === options.tab)?.key ?? "overview";
  const now = new Date();
  const today = todayIn(timeZone, now);
  const timeWeekStart = weekStartDate(today);
  const timelinePage = contactWithPersonPageNumber(options.tl);
  const timelineFilter = contactWithPersonFilter(options.kind);
  const timePage = contactTimePage(options.timePage);
  const moneyPage = contactMoneyPage(options.moneyPage);
  const page = active === "overview"
    ? await getContactPage(supabase, tenantId, id, enabled, timeZone, now, {
        hasMessages,
        hasPipeline,
        hasMail: hasMessages,
        includeActivityLog: can(role, "settings.write"),
      })
    : null;
  const person = page ? null : await getContact(supabase, tenantId, id);
  if (page && !page.ok) return <PageError failure={await logPageFailure(page.error, { tenantId, module: "contacts" })} />;
  if (person && !person.ok) return <PageError failure={await logPageFailure(person.error, { tenantId, module: "contacts" })} />;
  const record = page?.data?.contact ?? person?.data;
  if (!record) notFound();
  const canWrite = can(role, "contacts.write");
  const showMoney = canSeeMoney(role);
  const clientToken = canWrite ? await getClientPageToken(supabase, tenantId, id) : null;
  const clientLink = clientToken?.ok && clientToken.data ? clientPageLink(clientToken.data) : null;
  const { before, after } = z.object({ before: activityCursorParam, after: activityCursorParam }).parse(options);
  const [peers, fields, visits, activity, projects, contactTime, contactMoney, moneyWith, repeats, company, contactWork, timeline, files, contactOpen, reminderMode] = await Promise.all([
    page ? findSamePersonPeers(supabase, tenantId, { id, phone: record.phone, email: record.email }) : null,
    page ? readRecordFields(supabase, tenantId, "person", id, tenant.currency_code) : null,
    active === WORK_TAB_KEY ? getContactVisits(supabase, tenantId, id, timeZone, tenant.currency_code) : null,
    active === "activity" ? getContactTimeline(supabase, tenantId, id, enabled, before ?? after, !before && !!after) : null,
    page && hasProjects ? listProjectsForContact(supabase, tenantId, id, record.company_id) : null,
    page && hasProjects
      ? getContactTimePage(supabase, {
          contactId: id,
          weekStart: timeWeekStart,
          page: timePage,
        })
      : null,
    page && hasQuotes && showMoney
      ? getContactMoney(supabase, tenantId, id, {
          today,
          timeZone,
          currency: tenant.currency_code ?? null,
          page: moneyPage,
          addedOn: record.created_at,
        })
      : null,
    page && hasQuotes && showMoney
      ? getContactMoneyWith(supabase, tenantId, id, {
          today,
          currency: tenant.currency_code ?? null,
        })
      : null,
    page && hasQuotes ? listCustomerInvoiceRepeats(supabase, tenantId, { contactId: id }) : null,
    record.company_id ? getCompany(supabase, tenantId, record.company_id) : null,
    page
      ? getContactWorkSummary(supabase, tenantId, id, {
          timeZone,
          today,
          now,
          currency: tenant.currency_code ?? null,
          bookingDetailsAvailable: enabled.includes("booking_page"),
          features: { hasQuotes, hasTasks, hasCalendar },
        })
      : null,
    active === "overview"
      ? getContactTimelinePage(supabase, tenantId, id, {
          page: timelinePage,
          filter: timelineFilter,
          canSeeMoney: showMoney,
          timeZone,
          now,
          today,
          workWord: tenant.work_word,
          bookingDetailsAvailable: enabled.includes("booking_page"),
          features: {
            hasMessages,
            hasCalendar: hasCalendar || enabled.includes("booking_page"),
            hasQuotes,
            hasInvoices: hasQuotes,
            hasTasks,
          },
          currency: tenant.currency_code ?? null,
        })
      : null,
    page ? listRecordFiles(supabase, tenantId, { kind: "contact", id }) : null,
    page && hasQuotes && showMoney
      ? getOpenChase(supabase, tenantId, {
          today,
          currency: tenant.currency_code ?? null,
          contactId: id,
        })
      : null,
    page && hasQuotes && showMoney
      ? getCustomerInvoiceReminderMode(supabase, tenantId)
      : null,
  ]);
  for (const result of [fields, visits, activity, projects, contactTime, contactMoney, moneyWith, repeats, timeline, company, contactWork, contactOpen]) {
    if (result && !result.ok) return <PageError failure={await logPageFailure(result.error, { tenantId, module: "contacts" })} />;
  }
  // Tracked hours come from the existing project time helper, by the open
  // contact's project ids and the time_entries_tenant_project_idx index.
  const projectHours =
    page && hasProjects && projects?.ok && projects.data.length > 0
      ? await getProjectTimeTotals(supabase, tenantId, {
          projectIds: projects.data.map((project) => project.id),
          weekStart: timeWeekStart,
          today,
        })
      : null;
  if (projectHours && !projectHours.ok) {
    return <PageError failure={await logPageFailure(projectHours.error, { tenantId, module: "contacts" })} />;
  }
  const openChase = contactOpen?.ok ? contactOpen.data : null;
  const reminderOff = !reminderMode?.ok || reminderMode.data === "off";
  const canRemind = canWrite && !reminderOff;
  return (
    <>
      <PageHeader
        backHref="/contacts"
        breadcrumbs={[{ label: "Contacts", href: "/contacts" }, { label: record.name }]}
        actions={
          <ContactDetailActions contact={record} hasQuotes={hasQuotes} hasCalendar={hasCalendar} />
        }
      />
      <ContactIdentityCard
        contact={record}
        company={company?.ok ? company.data : null}
        dealStage={page?.data?.deals[0]?.stage ?? null}
        dealOwner={page?.data?.deals[0]?.owner ?? null}
        showHeaderDetails
        className="mb-3"
      />
      {canWrite ? <ContactClientLink contactId={record.id} link={clientLink} /> : null}
      <ContactTabs tabs={tabs} active={active} basePath={`/contacts/${record.id}`} />
      {timeline?.ok && timeline.data ? (
        <ContactWithPerson
          data={timeline.data}
          contactId={record.id}
          timeZone={timeZone}
        />
      ) : null}
      {activity?.ok && (
        <ActivityFeed {...activity.data} timeZone={timeZone} baseHref={`/contacts/${id}?tab=activity`} hasCursor={!!(before || after)} />
      )}
      {visits?.ok && <ContactVisits data={visits.data} workWord={tenant.work_word} />}
      {page?.data && (
        <ContactPageBlocks
          data={page.data}
          timeZone={timeZone}
          canBook={enabled.includes("booking_page")}
          hasMessages={hasMessages}
          hasMail={hasMessages}
          showActivity={can(role, "settings.write")}
          hasPipeline={hasPipeline}
          hasTasks={hasTasks}
          hasProjects={hasProjects}
          hasQuotes={hasQuotes}
          invoiceRepeats={repeats?.ok ? repeats.data : []}
          canWriteInvoices={can(role, "settings.write")}
          projects={projects?.ok ? projects.data : []}
          hoursByProject={projectHours?.ok ? projectHours.data : null}
          currency={tenant.currency_code ?? null}
          peers={peers?.ok ? peers.data : []}
          timeline={timeline?.ok ? timeline.data : null}
        >
          {fields?.ok && <ContactFields fields={fields.data.fields} currency={tenant.currency_code} />}
        </ContactPageBlocks>
      )}
      {page?.data && moneyWith?.ok ? (
        <ContactMoneyWithCard
          name={record.name}
          facts={moneyWith.data}
          currency={tenant.currency_code}
          contactId={record.id}
        />
      ) : null}
      {page?.data && hasQuotes && showMoney && contactMoney?.ok ? (
        <ContactMoneyCard data={contactMoney.data} contactId={record.id} />
      ) : null}
      {page?.data && openChase ? (
        <ContactOpenCard
          data={openChase}
          contactId={record.id}
          canWrite={canWrite}
          canRemind={canRemind}
          today={today}
          timeZone={timeZone}
        />
      ) : null}
      {page?.data && hasProjects && contactTime?.ok ? (
        <ContactTimeCard data={contactTime.data} contactId={record.id} />
      ) : null}
      {page?.data && files && !files.ok ? (
        <PanelError failure={await logPageFailure(files.error, { tenantId, module: "contacts" })} />
      ) : null}
      {page?.data && files?.ok ? (
        <RecordFiles
          target={{ kind: "contact", id: record.id }}
          files={files.data}
          canWrite={can(role, "contacts.write")}
          storageReady={isFileStorageConfigured()}
        />
      ) : null}
      {page?.data && contactWork?.ok ? (
        <ContactWorkSummary
          summary={contactWork.data}
          contactId={record.id}
          currency={tenant.currency_code ?? null}
          showQuotes={hasQuotes}
          showVisits={hasCalendar}
          showTasks={hasTasks}
        />
      ) : null}
    </>
  );
}
