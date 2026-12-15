import type { Metadata } from "next";
import { ImportPeople } from "@/components/client/ImportPeople";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Import people" };

export default async function ImportPeoplePage() {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "contacts" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  return (
    <>
      <PageHeader
        title="Import people"
        backHref="/contacts"
        breadcrumbs={[{ label: "Contacts", href: "/contacts" }, { label: "Import people" }]}
        description="Add many people from one file, and skip the ones you already have."
        info={
          <InfoPopover
            title="Import people"
            label="Import people"
            body="Choose a comma-separated file or paste the text. The first row holds the column names. Pick which column is the name, the phone, the email, the company and the tags. A column that is not one of these can become your own field on each person, fill one of your fields, or be skipped. The app shows the first five rows before you save. A person whose phone or email is already on your list is skipped and named, never added twice, and a value they already hold is kept."
          />
        }
      />
      <ImportPeople />
    </>
  );
}
