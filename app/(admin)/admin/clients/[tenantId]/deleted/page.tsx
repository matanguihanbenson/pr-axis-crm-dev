import type { Metadata } from "next";
import Link from "next/link";
import { DeletedRecordsCard } from "@/components/admin/clients/DeletedRecordsCard";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageHeader } from "@/components/shared/PageHeader";
import { getAdminSession } from "@/lib/auth/session";
import { listDeletedTenantRecords } from "@/lib/db/deleted-records";
import { getTenantById } from "@/lib/db/tenants";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Deleted records" };

export default async function DeletedRecordsPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const session = await getAdminSession();
  if (!session.ok) return <ErrorBox error={session.error} showCode />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const { tenantId } = await params;
  const tenant = await getTenantById(supabase, tenantId);
  if (!tenant.ok) return <ErrorBox error={tenant.error} showCode />;
  if (!tenant.data) return <ErrorBox error={{ code: "CRM_TENANT_NOT_FOUND" }} showCode />;

  const records = await listDeletedTenantRecords(tenantId);
  if (!records.ok) return <ErrorBox error={records.error} showCode />;

  return (
    <>
      <Breadcrumbs
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Clients", href: "/admin/clients" },
          { label: tenant.data.business_name, href: `/admin/clients/${tenantId}` },
          { label: "Deleted records" },
        ]}
      />

      <PageHeader
        title="Deleted records"
        description={`Soft-deleted records for ${tenant.data.business_name}. Restoring a record brings it back with all its data.`}
        actions={
          <Link
            href={`/admin/clients/${tenantId}?tab=actions`}
            className="text-sm text-accent underline-offset-2 hover:underline"
          >
            Back to the client
          </Link>
        }
      />

      <DeletedRecordsCard tenantId={tenantId} records={records.data} />
    </>
  );
}
