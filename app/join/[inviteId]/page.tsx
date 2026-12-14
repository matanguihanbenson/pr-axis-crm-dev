import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { JoinForm } from "@/components/join/JoinForm";
import { readJoinInvite } from "@/lib/db/team-join";
import { TEAM_WORDS } from "@/lib/db/team";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Join" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The link of one invite. A visitor holds no session, so the page reads its one
 * row with the service role and shows the business that invited them. A code
 * that is used, expired or locked says what to do instead of a form.
 */
export default async function JoinPage({
  params,
}: {
  params: Promise<{ inviteId: string }>;
}) {
  const { inviteId } = await params;
  if (!UUID.test(inviteId)) notFound();

  const admin = getAdminSupabase();
  if (!admin) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const invite = await readJoinInvite(admin, inviteId);
  if (!invite.ok) return <ErrorBox error={invite.error} showCode />;
  if (invite.data.status === "missing") notFound();

  const closed =
    invite.data.status === "expired"
      ? TEAM_WORDS.inviteExpired
      : invite.data.status === "accepted"
        ? TEAM_WORDS.inviteUsed
        : invite.data.status === "locked"
          ? TEAM_WORDS.inviteLocked
          : null;

  return (
    <main className="mx-auto w-full max-w-[40rem] px-4 py-12 sm:px-6">
      <section className="rounded-card border border-hairline bg-surface p-6 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Join {invite.data.businessName}
        </h1>
        <div className="mt-3">
          {closed ? (
            <p className="text-sm text-muted">{closed}</p>
          ) : (
            <JoinForm
              inviteId={inviteId}
              email={invite.data.email}
              businessName={invite.data.businessName}
              inviterName={invite.data.inviterName}
            />
          )}
        </div>
      </section>
    </main>
  );
}
