import type { Metadata } from "next";
import { Columns3 } from "lucide-react";
import Link from "next/link";
import { PipelineBoard } from "@/components/client/PipelineBoard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listContacts } from "@/lib/db/contacts";
import { listStages } from "@/lib/db/pipeline";
import { getServerSupabase } from "@/lib/supabase/server";
import { info as coreInfo } from "@/features/core_crm/info";

export const metadata: Metadata = { title: "Pipeline" };

export default async function PipelinePage() {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "core_crm", "pipeline");
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const tenantId = tenant.id;
  const [stages, contacts] = await Promise.all([
    listStages(supabase, tenantId),
    listContacts(supabase, tenantId),
  ]);

  if (!stages.ok) return <ErrorBox error={stages.error} />;
  if (!contacts.ok) return <ErrorBox error={contacts.error} />;

  return (
    <>
      <PageHeader
        title="Pipeline"
        description="Drag a card to another stage when someone moves forward."
        info={
          <InfoPopover
            title="Pipeline"
            label="Pipeline"
            body="Each column is a stage in your process. A card is one person. Drag it to the right as they move forward, and tap it to see the whole history. On a phone, the same people are grouped in a list by stage."
          />
        }
      />

      {contacts.data.length === 0 ? (
        <EmptyState
          icon={Columns3}
          title="Your board is empty"
          description="Add your first contact and it appears in the New stage. From there, drag it forward as the conversation moves."
          action={
            <Link href="/contacts" className="text-xs text-accent hover:underline">
              Add a contact
            </Link>
          }
        />
      ) : (
        <PipelineBoard stages={stages.data} contacts={contacts.data} />
      )}

      <p className="mt-3 text-xs text-muted">{coreInfo.body.split(".")[0]}.</p>
    </>
  );
}
