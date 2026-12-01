import type { Metadata } from "next";
import { CreateClientForm } from "@/components/admin/clients/provision/CreateClientForm";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { getAdminSession } from "@/lib/auth/session";
import { readNewTenantModuleIds } from "@/lib/db/platform-modules";
import { platformChannelAvailability } from "@/lib/providers/platform";

export const metadata: Metadata = { title: "Add client" };

export default async function NewClientPage() {
  const session = await getAdminSession();
  if (!session.ok) return <ErrorBox error={session.error} showCode />;

  return (
    <>
      <Breadcrumbs
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Clients", href: "/admin/clients" },
          { label: "Add client" },
        ]}
      />
      <PageHeader
        title="Add client"
        description="Create the tenant, then send the client their onboarding link."
        info={
          <InfoPopover
            title="Adding a client"
            label="adding a client"
            body="Creating a client writes its record, its module switches, and an onboarding invite. The onboarding link, the access code, and the review link are generated for you. Send the link and the code to the client, and they fill in the rest on their own page."
          />
        }
        actions={
          <Button href="/admin/clients" variant="secondary">
            Cancel
          </Button>
        }
      />
      <CreateClientForm
        channels={await platformChannelAvailability()}
        defaultModuleIds={await readNewTenantModuleIds()}
      />
    </>
  );
}
