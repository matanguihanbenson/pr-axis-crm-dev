import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { TeamPeople } from "@/components/client/team/TeamPeople";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession, getEnabledFeatureKeys } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { featureKey } from "@/lib/modules";
import {
  listTeamPeople,
  teamBusiestLine,
  teamCountSentence,
  visibleTeamPeople,
  type PendingInvite,
  type TeamPerson,
  type TeamRole,
} from "@/lib/db/team";
import { readTeamWork } from "@/lib/db/team-work";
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
  if (!isClientRole(role)) notFound();
  const viewerRole: TeamRole = role === "client_admin" ? "client_admin" : "client_user";
  const isOwner = viewerRole === "client_admin";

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

  let allPeople: TeamPerson[];
  let pending: PendingInvite[] = [];
  if (isOwner) {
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

    allPeople = people.data;
    pending = invites.data.map((row) => ({
      id: row.id,
      email: row.email,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    }));
  } else {
    // A Staff member reads only their own membership, never the team list RPC.
    allPeople = [
      {
        userId: session.data.userId,
        name: session.data.profile.full_name ?? "",
        email: session.data.email ?? session.data.profile.email,
        role: "client_user",
        joinedAt: null,
      },
    ];
  }

  const people = visibleTeamPeople(allPeople, session.data.userId, viewerRole);
  const today = dateInZone(new Date(), tenant.timezone ?? "UTC");
  const [workload, featureKeys] = await Promise.all([
    readTeamWork(supabase, tenant.id, today, people),
    getEnabledFeatureKeys(tenant.id),
  ]);
  if (!workload.ok) {
    return (
      <PanelError
        failure={await logPageFailure(workload.error, {
          tenantId: tenant.id,
          module: "team",
        })}
      />
    );
  }

  const dealList =
    workload.data.dealListExact &&
    featureKeys.includes(featureKey("core_crm", "pipeline"));
  const busiest = teamBusiestLine(
    people,
    workload.data.work,
    viewerRole,
    isOwner ? allPeople.length : 0,
  );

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
          people={people}
          invites={pending}
          viewerId={session.data.userId}
          viewerRole={viewerRole}
          work={workload.data.work}
          dealList={dealList}
          busiestLine={busiest}
          businessName={tenant.business_name}
          initialInviteOpen={isOwner && params.invite === "1"}
        />
        {isOwner ? (
          <p className="text-xs text-muted">{teamCountSentence(allPeople.length)}</p>
        ) : null}
      </div>
    </>
  );
}
