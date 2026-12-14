import type { Metadata } from "next";
import { FieldsEditor } from "@/components/client/fields/FieldsEditor";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listFieldDefs } from "@/lib/db/custom-fields";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your fields" };

export default async function FieldsPage() {
  const session = await getClientSession();
  if (!session.ok) {
    return (
      <PageError
        failure={await logPageFailure(
          session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
          { module: "core_crm" },
        )}
      />
    );
  }

  const { tenant, role } = session.data;
  if (role !== "client_admin" && role !== "client_user") {
    return <ErrorBox error={{ code: "CRM_UNAUTHORIZED" }} />;
  }
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;
  }

  const fields = await listFieldDefs(supabase, tenant.id, "person");
  if (!fields.ok) {
    return <PageError failure={await logPageFailure(fields.error, { tenantId: tenant.id, module: "core_crm" })} />;
  }

  return (
    <>
      <PageHeader
        title="Your fields"
        backHref="/settings"
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Your fields" }]}
        description="Keep the facts you already track on a person, inside the CRM."
        info={
          <InfoPopover
            title="Your fields"
            label="Your fields"
            body="A field is one fact you keep on a person, such as a bike size or a serial number. Add up to 20 for a person. A field shows on every person's card and in the edit form. Set one aside to hide it; its values rest for 30 days. Never keep health or identity data in a custom field."
          />
        }
      />
      <FieldsEditor fields={fields.data} />
    </>
  );
}
