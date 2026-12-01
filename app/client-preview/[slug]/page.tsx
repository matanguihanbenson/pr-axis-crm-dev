import type { Metadata } from "next";
import { ClientPreview } from "@/components/client-preview/ClientPreview";
import { ClientPreviewFrame } from "@/components/client-preview/ClientPreviewFrame";
import { ClientPreviewInactive } from "@/components/client-preview/ClientPreviewInactive";
import { reviewTokenMatches } from "@/lib/auth/review-token";
import {
  clientPreviewDisplay,
  getClientPreviewTenant,
  listClientPreviewModuleIds,
  listClientPreviewStageNames,
} from "@/lib/db/client-preview";

export const metadata: Metadata = {
  title: "Client preview",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function ClientPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { slug } = await params;
  const { token } = await searchParams;

  const tenant = await getClientPreviewTenant(slug);
  if (!tenant.ok || !tenant.data) return <ClientPreviewInactive />;

  if (!tenant.data.preview_enabled) return <ClientPreviewInactive />;

  if (tenant.data.preview_expires_at) {
    const expiresAt = new Date(tenant.data.preview_expires_at).getTime();
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      return <ClientPreviewInactive />;
    }
  }

  if (!reviewTokenMatches(tenant.data.preview_token, token)) {
    return <ClientPreviewInactive />;
  }

  const [modules, stages] = await Promise.all([
    listClientPreviewModuleIds(tenant.data.id),
    listClientPreviewStageNames(tenant.data.id),
  ]);
  if (!modules.ok || !stages.ok) return <ClientPreviewInactive />;

  const display = clientPreviewDisplay(tenant.data);

  return (
    <ClientPreviewFrame tenant={display}>
      <ClientPreview
        tenant={display}
        enabledModuleIds={modules.data}
        stages={stages.data}
      />
    </ClientPreviewFrame>
  );
}
