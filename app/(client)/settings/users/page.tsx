import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { TeamPeople } from "@/components/client/team/TeamPeople";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { teamCountSentence, listTeamPeople, type PendingInvite } from "@/lib/db/team";
import { listTenantInvites } from "@/lib/db/tenant-invites";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  const params = await searchParams;
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "team" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  // A Member never sees this screen: the page is not there, so no Member reads
  // a refusal. A praxis admin uses the admin panel instead (UR2, UR6).
  if (!can(role, "settings.write") || role !== "client_admin") notFound();

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "team",
        })}
      />
    );
  }

  const [people, invites] = await Promise.all([
    listTeamPeople(supabase),
    listTenantInvites(supabase, tenant.id),
  ]);

  if (!people.ok) {
    return (
      <PanelError
        failure={await logPageFailure(people.error, {
          tenantId: tenant.id,
          module: "team",
        })}
      />
    );
  }
  if (!invites.ok) {
    return (
      <PanelError
        failure={await logPageFailure(invites.error, {
          tenantId: tenant.id,
          module: "team",
        })}
      />
    );
  }

  const pending: PendingInvite[] = invites.data.map((row) => ({
    id: row.id,
    email: row.email,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }));

  return (
    <>
      <PageHeader
        title="Users"
        description="The people who sign in for this business, and what each one may do."
        backHref="/settings"
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Users" }]}
      />

      <div className="space-y-4">
        <TeamPeople
          people={people.data}
          invites={pending}
          viewerId={session.data.userId}
          businessName={tenant.business_name}
          initialInviteOpen={params.invite === "1"}
        />
        <p className="text-xs text-muted">{teamCountSentence(people.data.length)}</p>
      </div>
    </>
  );
}
