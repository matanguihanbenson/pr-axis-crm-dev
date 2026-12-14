import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContactDetailActions } from "@/components/client/ContactDetailActions";
import { ContactIdentityCard } from "@/components/client/ContactIdentityCard";
import { ContactPageBlocks } from "@/components/client/ContactPageBlocks";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { getContactPage } from "@/lib/db/contact-page";
import { findSamePersonPeers } from "@/lib/db/contacts";
import { getServerSupabase } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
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

      <ContactPageBlocks
        data={page.data}
        timeZone={timeZone}
        canBook={enabled.includes("booking_page")}
        peers={peers.ok ? peers.data : []}
      />
    </>
  );
}
