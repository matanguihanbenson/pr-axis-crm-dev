import { GuidesBrowser } from "@/components/client/guides/GuidesBrowser";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageHeader } from "@/components/shared/PageHeader";
import { getClientSession } from "@/lib/auth/session";
import { listPublishedGuides } from "@/lib/db/guides";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata = { title: "Help centre" };

export default async function HelpCentrePage() {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { role } = session.data;
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const guides = await listPublishedGuides(supabase);
  if (!guides.ok) return <ErrorBox error={guides.error} showCode={role === "praxis_admin"} />;

  return (
    <>
      <PageHeader
        title="Help centre"
        description="Guides to help you use your CRM. If your answer is not here, submit a ticket."
      />
      <GuidesBrowser guides={guides.data} />
    </>
  );
}
