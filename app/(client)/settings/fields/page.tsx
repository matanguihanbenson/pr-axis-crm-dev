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

  const [personFields, dealFields, companyFields] = await Promise.all([
    listFieldDefs(supabase, tenant.id, "person"),
    listFieldDefs(supabase, tenant.id, "deal"),
    listFieldDefs(supabase, tenant.id, "company"),
  ]);
  if (!personFields.ok) {
    return <PageError failure={await logPageFailure(personFields.error, { tenantId: tenant.id, module: "core_crm" })} />;
  }
  if (!dealFields.ok) {
    return <PageError failure={await logPageFailure(dealFields.error, { tenantId: tenant.id, module: "core_crm" })} />;
  }
  if (!companyFields.ok) {
    return <PageError failure={await logPageFailure(companyFields.error, { tenantId: tenant.id, module: "core_crm" })} />;
  }

  return (
    <>
      <PageHeader
        title="Your fields"
        backHref="/settings"
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Your fields" }]}
        description="Keep the facts you already track on a person, a deal or a company, inside the CRM."
        info={
          <InfoPopover
            title="Your fields"
            label="Your fields"
            body="A field is one fact you keep on a person, a deal or a company, such as a bike size or a serial number. Add up to 20 for each one. A field shows on every record of that kind and in its edit form. Set one aside to hide it; its values rest for 30 days. Never keep health or identity data in a custom field."
          />
        }
      />
      <FieldsEditor
        fieldsByType={{
          person: personFields.data,
          deal: dealFields.data,
          company: companyFields.data,
        }}
      />
    </>
  );
}
