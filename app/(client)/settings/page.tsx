import type { Metadata } from "next";
import { TenantSettingsForm } from "@/components/client/TenantSettingsForm";
import { ThemePicker } from "@/components/shared/ThemePicker";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} showCode />;

  const { tenant, role } = session.data;

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your business details, your alerts, and the links your customers receive."
        info={
          <InfoPopover
            title="Settings"
            label="Settings"
            body="Everything here is yours to change. The wording of your automated messages is managed with pr-axis for now, so the system never sends something you have not approved."
          />
        }
      />

      <TenantSettingsForm tenant={tenant} canWrite={can(role, "settings.write")} />

      <div className="mt-4">
        <ThemePicker />
      </div>

      <p className="mt-6 text-xs text-muted">
        Message wording, pipeline stage editing, staff invites, data export, and two factor
        authentication are managed by pr-axis during setup in this phase.
      </p>
    </>
  );
}
