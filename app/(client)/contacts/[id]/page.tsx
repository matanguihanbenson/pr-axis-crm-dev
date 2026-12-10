import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ContactActivity } from "@/components/client/ContactActivity";
import { ContactOverview } from "@/components/client/ContactOverview";
import { ContactBookings } from "@/components/client/ContactBookings";
import { ContactDetailActions } from "@/components/client/ContactDetailActions";
import { ContactIdentityCard } from "@/components/client/ContactIdentityCard";
import { DetailTabs } from "@/components/shared/DetailTabs";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import {
  getClientSession,
  getEnabledModuleIds,
  getEnabledFeatureKeys,
} from "@/lib/auth/session";
import {
  getContact,
  getContactTimeline,
  type ActivityCursor,
} from "@/lib/db/contacts";
import { listCompanies } from "@/lib/db/companies";
import { listContactOpportunities } from "@/lib/db/opportunities";
import { followUpAssignees } from "@/lib/db/follow-up";
import { BOOKING_PAGE_SIZE, filteredBookings } from "@/lib/db/appointments";
import { readBookingFilters } from "@/lib/booking-filters";
import { featureKey } from "@/lib/modules";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Contact" };

const cursorParam = z
  .string()
  .max(128)
  .transform((value) => value.split("~"))
  .pipe(
    z.tuple([
      z.iso.datetime({ offset: true }),
      z.uuid(),
      z.enum(["message", "appointment", "workflow"]),
    ]),
  )
  .transform(([at, id, kind]) => ({ at, id, kind }))
  .optional()
  .catch(undefined);

const options = z.object({
  before: cursorParam,
  after: cursorParam,
  tab: z.enum(["overview", "activity", "bookings"]).catch("overview"),
  page: z.coerce.number().int().min(1).max(100000).catch(1),
});

export default async function ContactDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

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
  const [contact, enabled] = await Promise.all([
    getContact(supabase, tenantId, id),
    getEnabledModuleIds(tenantId),
  ]);
  if (!contact.ok) return <ErrorBox error={contact.error} />;
  if (!contact.data) notFound();
  const record = contact.data;
  const { tab, page, before, after } = options.parse(await searchParams);
  const bookingEnabled = enabled.includes("booking_page");
  if (tab === "bookings" && !bookingEnabled) notFound();
  const tabs = [
    { value: "overview", label: "Overview" },
    { value: "activity", label: "Activity" },
  ];
  if (bookingEnabled) tabs.push({ value: "bookings", label: "Bookings" });
  const basePath = `/contacts/${id}`;
  const timeZone = tenant.timezone ?? "Asia/Manila";
  let content;
  let pages = 1;
  let activityLinks;
  if (tab === "activity") {
    const timeline = await getContactTimeline(
      supabase,
      tenantId,
      id,
      enabled,
      before ?? after,
      !before && !!after,
    );
    if (timeline.ok) {
      const { items, previous, next } = timeline.data;
      const href = (direction: "before" | "after", edge: ActivityCursor) => {
        const query = new URLSearchParams({
          tab,
          [direction]: [edge.at, edge.id, edge.kind].join("~"),
        });
        return basePath + "?" + query.toString();
      };
      content = <ContactActivity items={items} timeZone={timeZone} />;
      activityLinks = (previous ||
        next ||
        (!items.length && (before || after))) && (
        <nav
          aria-label="Activity pagination"
          className="flex gap-4 text-sm text-accent"
        >
          {previous && (
            <Link prefetch={false} href={href("after", previous)}>
              Previous
            </Link>
          )}
          {next && (
            <Link prefetch={false} href={href("before", next)}>
              Next
            </Link>
          )}
          {!items.length && (
            <Link href={basePath + "?tab=activity"}>Newest activity</Link>
          )}
        </nav>
      );
    } else content = <ErrorBox error={timeline.error} />;
  } else if (tab === "bookings") {
    const bookings = await filteredBookings(
      supabase,
      tenantId,
      readBookingFilters({}),
      timeZone,
      page,
      id,
    );
    if (bookings.ok) {
      pages = Math.max(1, Math.ceil(bookings.data.total / BOOKING_PAGE_SIZE));
      content = (
        <ContactBookings rows={bookings.data.rows} timeZone={timeZone} />
      );
    } else content = <ErrorBox error={bookings.error} />;
  } else {
    const pipelineEnabled = (await getEnabledFeatureKeys(tenantId)).includes(
      featureKey("core_crm", "pipeline"),
    );
    const [companies, deals] = await Promise.all([
      listCompanies(supabase, tenantId, { includeArchived: true }),
      pipelineEnabled ? listContactOpportunities(supabase, tenantId, id) : null,
    ]);
    if (!companies.ok) content = <ErrorBox error={companies.error} />;
    else if (deals && !deals.ok) content = <ErrorBox error={deals.error} />;
    else {
      const members = deals?.data.length
        ? await followUpAssignees(supabase)
        : null;
      content = (
        <ContactOverview
          record={record}
          companies={companies.data}
          opportunities={deals?.data ?? []}
          pipelineEnabled={pipelineEnabled}
          members={members}
          userId={session.data.userId}
        />
      );
    }
  }

  return (
    <>
      <PageHeader
        title={record.name}
        backHref="/contacts"
        breadcrumbs={[
          { label: "Contacts", href: "/contacts" },
          { label: record.name },
        ]}
        actions={<ContactDetailActions contact={record} />}
      />

      <ContactIdentityCard contact={record} showName={false} className="mb-4" />

      <DetailTabs active={tab} basePath={basePath} tabs={tabs} />
      <section
        aria-label={tabs.find((item) => item.value === tab)?.label}
        className="mt-4 space-y-4"
      >
        {content}
        {activityLinks}
        <Pagination
          page={page}
          pages={pages}
          href={(n) => `${basePath}?tab=${tab}&page=${n}`}
        />
      </section>
    </>
  );
}
