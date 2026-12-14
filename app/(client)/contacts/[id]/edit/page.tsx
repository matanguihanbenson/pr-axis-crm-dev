import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContactForm } from "@/components/client/ContactForm";
import { ContactIdentityCard } from "@/components/client/ContactIdentityCard";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { FactList } from "@/components/shared/FactList";
import { PageHeader } from "@/components/shared/PageHeader";
import { TagList } from "@/components/shared/TagList";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { getCompany } from "@/lib/db/companies";
import { getContact } from "@/lib/db/contacts";
import { readRecordFields } from "@/lib/db/custom-fields";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDateTime, formatRelative } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Edit details" };

export default async function ContactEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const { id } = await params;
  const contact = await getContact(supabase, tenant.id, id);

  if (!contact.ok) return <ErrorBox error={contact.error} showCode={role === "praxis_admin"} />;
  if (!contact.data) notFound();

  const record = contact.data;
  const company = record.company_id
    ? await getCompany(supabase, tenant.id, record.company_id)
    : { ok: true as const, data: null };
  if (!company.ok) return <ErrorBox error={company.error} showCode={role === "praxis_admin"} />;

  const fields = await readRecordFields(
    supabase,
    tenant.id,
    "person",
    record.id,
    tenant.currency_code,
  );
  if (!fields.ok) return <ErrorBox error={fields.error} showCode={role === "praxis_admin"} />;

  // Facts the form does not carry. Name and contact details are editable on
  // the left, so the rail does not restate them.
  const details: Array<[string, string]> = [
    ["Last activity", formatRelative(record.last_activity_at)],
    ["Added", formatDateTime(record.created_at)],
  ];

  return (
    <>
      <PageHeader
        title="Edit details"
        description="Changes are saved to this contact only."
        backHref={`/contacts/${record.id}`}
        breadcrumbs={[
          { label: "Contacts", href: "/contacts" },
          { label: record.name, href: `/contacts/${record.id}` },
          { label: "Edit details" },
        ]}
      />

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Contact details" />
          <CardBody className="border-t border-hairline">
            <ContactForm
              contact={record}
              companyName={company.data?.name ?? ""}
              fields={fields.data.fields}
              currency={tenant.currency_code}
            />
          </CardBody>
        </Card>

        <div className="space-y-4">
          <ContactIdentityCard contact={record} headingLevel="h2" />

          <Card>
            <CardHeader title="Details" />
            <CardBody className="border-t border-hairline">
              <FactList rows={details} />
              <TagList tags={record.tags} />
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
