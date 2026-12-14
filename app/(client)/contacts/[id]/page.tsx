import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContactDetailActions } from "@/components/client/ContactDetailActions";
import { ContactFields } from "@/components/client/ContactFields";
import { ContactIdentityCard } from "@/components/client/ContactIdentityCard";
import { ContactPageBlocks } from "@/components/client/ContactPageBlocks";
import { ContactTabs } from "@/components/client/ContactTabs";
import { ContactVisits } from "@/components/client/ContactVisits";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { getContactPage } from "@/lib/db/contact-page";
import { contactTabs, getContactVisits } from "@/lib/db/contact-visits";
import { readRecordFields } from "@/lib/db/custom-fields";
import { findSamePersonPeers } from "@/lib/db/contacts";
import { getServerSupabase } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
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
  const enabled = await getEnabledModuleIds(tenantId);
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const page = await getContactPage(supabase, tenantId, id, enabled, timeZone);
  if (!page.ok) {
    return <PageError failure={await logPageFailure(page.error, { tenantId, module: "contacts" })} />;
  }
  if (!page.data) notFound();
  const record = page.data.contact;
  const peers = await findSamePersonPeers(supabase, tenantId, {
    id: record.id,
    phone: record.phone,
    email: record.email,
  });
  const tabs = contactTabs(enabled.includes("calendar"));
  const requested = (await searchParams).tab;
  const active = tabs.find((tab) => tab.key === requested)?.key ?? "overview";
  const visits =
    active === "visits"
      ? await getContactVisits(
          supabase,
          tenantId,
          record.id,
          timeZone,
          tenant.currency_code,
        )
      : null;
  if (visits && !visits.ok) {
    return (
      <PageError failure={await logPageFailure(visits.error, { tenantId, module: "contacts" })} />
    );
  }
  const fields = active === "overview" ? await readRecordFields(supabase, tenantId, "person", record.id, tenant.currency_code) : null;
  if (fields && !fields.ok) {
    return <PageError failure={await logPageFailure(fields.error, { tenantId, module: "contacts" })} />;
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

      <ContactTabs tabs={tabs} active={active} basePath={`/contacts/${record.id}`} />

      {visits && visits.ok ? (
        <ContactVisits data={visits.data} />
      ) : (
        <>
          <ContactPageBlocks
            data={page.data}
            timeZone={timeZone}
            canBook={enabled.includes("booking_page")}
            peers={peers.ok ? peers.data : []}
          />
          {fields && fields.ok ? (
            <ContactFields fields={fields.data.fields} currency={tenant.currency_code} />
          ) : null}
        </>
      )}
    </>
  );
}
