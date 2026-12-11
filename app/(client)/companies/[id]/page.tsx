import { z } from "zod";
import { ActivityFeed } from "@/components/shared/ActivityFeed";
import { activityCursorParam } from "@/lib/activity-cursor";
import { readActivityPage } from "@/lib/db/contacts";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2 } from "lucide-react";
import { CompanyEditDialog } from "@/components/client/CompanyEditDialog";
import { DataTable, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { FactList } from "@/components/shared/FactList";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { getCompany, listCompanyPeople, type CompanyPerson } from "@/lib/db/companies";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { leadStateLabel } from "@/lib/leads";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Company" };

function personHref(row: CompanyPerson): string {
  return row.lifecycle === "won" ? `/contacts/${row.id}` : `/leads/${row.id}`;
}

const options = z.object({ before: activityCursorParam, after: activityCursorParam });

export default async function CompanyPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError
        ? session.error
        : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "companies" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const { id } = await params;
  const [company, people] = await Promise.all([
    getCompany(supabase, tenant.id, id),
    listCompanyPeople(supabase, tenant.id, id),
  ]);
  if (!company.ok) {
    const failure = await logPageFailure(company.error, {
      tenantId: tenant.id,
      module: "companies",
    });
    return (
      <>
        <PageHeader
          title="Company"
          backHref="/companies"
          breadcrumbs={[{ label: "Companies", href: "/companies" }]}
        />
        <PanelError failure={failure} />
      </>
    );
  }
  if (!company.data) notFound();

  const { before, after } = options.parse(await searchParams);
  const enabled = await getEnabledModuleIds(tenant.id);
  const activity = await readActivityPage(supabase, tenant.id, { companyId: id }, enabled, before ?? after, !before && !!after);
  const activityFailure = activity.ok ? null : await logPageFailure(activity.error, { tenantId: tenant.id, module: "companies" });
  const record = company.data;
  const columns: Column<CompanyPerson>[] = [
    {
      key: "name",
      header: "Name",
      render: (row) => (
        <Link
          href={personHref(row)}
          className="font-medium text-ink underline-offset-2 hover:underline"
        >
          {row.name}
        </Link>
      ),
    },
    {
      key: "state",
      header: "State",
      render: (row) => (
        <Badge tone={row.lifecycle === "won" ? "ok" : "neutral"}>{leadStateLabel(row.lifecycle)}</Badge>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      render: (row) => <span className="text-muted">{row.phone ?? "None"}</span>,
    },
    {
      key: "email",
      header: "Email",
      render: (row) => <span className="break-all text-muted">{row.email ?? "None"}</span>,
    },
  ];

  return (
    <>
      <PageHeader
        title={record.name}
        backHref="/companies"
        breadcrumbs={[{ label: "Companies", href: "/companies" }, { label: record.name }]}
        actions={
          <CompanyEditDialog
            company={{
              id: record.id,
              name: record.name,
              phone: record.phone,
              email: record.email,
              website: record.website,
            }}
          />
        }
      />

      <div className="space-y-4">
        <Card>
          <CardHeader title="Business" />
          <CardBody className="space-y-3 border-t border-hairline">
            <FactList
              rows={[
                ["Phone", record.phone ?? "None"],
                ["Email", record.email ?? "None"],
                ["Website", record.website ?? "None"],
                ["Added", formatDate(record.created_at, tenant.timezone ?? "UTC")],
              ]}
            />
          </CardBody>
        </Card>

        {people.ok ? (
          <DataTable
            columns={columns}
            rows={people.data}
            getRowKey={(row) => row.id}
            empty={
              <EmptyState
                headingLevel={2}
                icon={Building2}
                title="No people yet"
                description="Win a lead and choose this company, or open a contact and set their company."
              />
            }
          />
        ) : (
          <PanelError
            failure={await logPageFailure(people.error, {
              tenantId: tenant.id,
              module: "companies",
            })}
          />
        )}
        {activity.ok ? (
          <ActivityFeed {...activity.data} timeZone={tenant.timezone ?? "UTC"} baseHref={`/companies/${id}`} hasCursor={!!(before || after)} />
        ) : activityFailure && <PanelError failure={activityFailure} />}
      </div>
    </>
  );
}
