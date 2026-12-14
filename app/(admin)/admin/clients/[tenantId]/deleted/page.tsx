import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import { DeletedRecordsCard } from "@/components/admin/clients/DeletedRecordsCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { getAdminSession } from "@/lib/auth/session";
import { listDeletedTenantRecordCounts } from "@/lib/db/deleted-records";
import { getTenantById } from "@/lib/db/tenants";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Deleted records" };

export default async function DeletedRecordsPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <AdminPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const { tenantId } = await params;
  const tenant = await getTenantById(supabase, tenantId);
  if (!tenant.ok) return <AdminPageFailure error={tenant.error} />;
  if (!tenant.data) return <AdminPageFailure error={{ code: "CRM_TENANT_NOT_FOUND" }} />;

  const counts = await listDeletedTenantRecordCounts(tenantId);
  if (!counts.ok) return <AdminPageFailure error={counts.error} tenantId={tenantId} />;

  return (
    <>
      <PageHeader
        title="Deleted records"
        description={`Deleted records for ${tenant.data.business_name}, counted by type. The client restores a record from its own Trash.`}
        backHref={`/admin/clients/${tenantId}?tab=actions`}
        breadcrumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Clients", href: "/admin/clients" },
          { label: tenant.data.business_name, href: `/admin/clients/${tenantId}` },
          { label: "Deleted records" },
        ]}
        actions={
          <Link
            href={`/admin/clients/${tenantId}?tab=actions`}
            className="text-sm text-accent underline-offset-2 hover:underline"
          >
            Back to the client
          </Link>
        }
      />

      <DeletedRecordsCard counts={counts.data} />
    </>
  );
}
