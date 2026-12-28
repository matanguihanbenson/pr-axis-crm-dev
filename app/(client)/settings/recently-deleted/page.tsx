import type { Metadata } from "next";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { RecentlyDeletedList } from "@/components/client/settings/RecentlyDeletedList";
import { Card, CardHeader } from "@/components/ui/Card";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { listRecentlyDeleted } from "@/lib/db/recently-deleted";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { RECENTLY_DELETED_COPY } from "@/lib/recently-deleted";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Recently deleted" };

export default async function RecentlyDeletedPage() {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "settings" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PageError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "settings",
        })}
      />
    );
  }

  const rows = await listRecentlyDeleted(supabase, tenant.id);
  if (!rows.ok) {
    return (
      <PageError
        failure={await logPageFailure(rows.error, { tenantId: tenant.id, module: "settings" })}
      />
    );
  }

  return (
    <>
      <PageHeader
        title={RECENTLY_DELETED_COPY.title}
        description={RECENTLY_DELETED_COPY.description}
        backHref="/settings"
      />
      <Card>
        <CardHeader
          title={RECENTLY_DELETED_COPY.title}
          description={RECENTLY_DELETED_COPY.kept}
          info={
            <InfoPopover
              title={RECENTLY_DELETED_COPY.infoTitle}
              body={RECENTLY_DELETED_COPY.infoBody}
            />
          }
        />
        <RecentlyDeletedList rows={rows.data} canRestore={can(role, "contacts.write")} />
      </Card>
    </>
  );
}
