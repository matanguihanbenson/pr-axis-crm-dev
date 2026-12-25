import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageError, PanelError } from "@/components/shared/PageError";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { ContactStatementView } from "@/components/statement/ContactStatementView";
import { ContactStatementActions } from "@/components/client/contacts/ContactStatementActions";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { CONTACT_STATEMENT, statementLink } from "@/lib/contact-statement";
import {
  getContactStatement,
  getContactStatementToken,
} from "@/lib/db/contact-statements";
import { todayIn } from "@/lib/db/quotes";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: CONTACT_STATEMENT.title };

export default async function ContactStatementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "contacts" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = todayIn(timeZone);
  const canWrite = can(role, "contacts.write");
  const [statement, token] = await Promise.all([
    getContactStatement(supabase, tenant.id, id, today),
    canWrite ? getContactStatementToken(supabase, tenant.id, id) : Promise.resolve(null),
  ]);
  if (!statement.ok) {
    return (
      <PageError
        failure={await logPageFailure(statement.error, { tenantId: tenant.id, module: "contacts" })}
      />
    );
  }
  if (!statement.data) notFound();
  if (token && !token.ok) {
    return (
      <PanelError
        failure={await logPageFailure(token.error, { tenantId: tenant.id, module: "contacts" })}
      />
    );
  }
  const clientLink = token?.ok && token.data ? statementLink(token.data) : null;
  const contactName = statement.data.contactName ?? CONTACT_STATEMENT.contactFallback;

  return (
    <>
      <PageHeader
        backHref={`/contacts/${id}`}
        breadcrumbs={[
          { label: "Contacts", href: "/contacts" },
          { label: contactName, href: `/contacts/${id}` },
          { label: CONTACT_STATEMENT.title },
        ]}
        actions={
          <ContactStatementActions contactId={id} initialLink={clientLink} canWrite={canWrite} />
        }
      />
      <div className="mx-auto w-full max-w-3xl">
        <div className="rounded-card border border-hairline bg-raised p-4 sm:p-6">
          <ContactStatementView statement={statement.data} />
        </div>
      </div>
    </>
  );
}
