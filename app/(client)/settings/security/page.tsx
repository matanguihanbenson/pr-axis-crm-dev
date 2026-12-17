import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import {
  SignInSecurityPanel,
  type SecuritySessionView,
  type SignInEventView,
} from "@/components/client/SignInSecurityPanel";
import { getClientSession } from "@/lib/auth/session";
import { currentSessionId } from "@/lib/auth/session-security";
import { listAccountSessions, listOwnSignInEvents } from "@/lib/db/sign-in-security";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { describeUserAgent } from "@/lib/utils/user-agent";

export const metadata: Metadata = { title: "Sign-in and security" };

const INFO_BODY =
  "This page shows the browsers and devices signed in to your account, and the last 20 sign-in attempts. Signing out a device ends its session at once. Sign-in records are kept for 90 days. We keep only a short browser label and a coarse network prefix, never your password, tokens or full IP address.";

export default async function SecurityPage() {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "auth" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role, userId } = session.data;
  if (role !== "client_admin") notFound();

  const supabase = await getServerSupabase();
  const admin = getAdminSupabase();
  if (!supabase || !admin) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "auth",
        })}
      />
    );
  }

  const [sessions, events] = await Promise.all([
    listAccountSessions(admin, userId),
    listOwnSignInEvents(supabase, tenant.id, userId, 20),
  ]);

  if (!sessions.ok) {
    return (
      <PanelError
        failure={await logPageFailure(sessions.error, {
          tenantId: tenant.id,
          module: "auth",
        })}
      />
    );
  }
  if (!events.ok) {
    return (
      <PanelError
        failure={await logPageFailure(events.error, {
          tenantId: tenant.id,
          module: "auth",
        })}
      />
    );
  }

  const currentId = await currentSessionId();
  const sessionViews: SecuritySessionView[] = sessions.data.map((row) => ({
    id: row.id,
    label: describeUserAgent(row.user_agent),
    lastActiveAt: row.updated_at ?? row.created_at,
    current: row.id === currentId,
  }));
  const eventViews: SignInEventView[] = events.data.map((row) => ({
    id: row.id,
    time: row.created_at,
    result: row.result,
    label: describeUserAgent(row.user_agent),
  }));

  return (
    <>
      <PageHeader
        title="Sign-in and security"
        description="See where this account is signed in, and recent sign-in activity."
        backHref="/settings"
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Sign-in and security" }]}
        info={<InfoPopover title="Sign-in and security" label="Sign-in and security" body={INFO_BODY} />}
      />

      <SignInSecurityPanel
        initialSessions={sessionViews}
        events={eventViews}
        timezone={tenant.timezone}
      />
    </>
  );
}
