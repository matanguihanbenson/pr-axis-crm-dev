import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { Pagination } from "@/components/shared/Pagination";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { HeldMailList } from "@/components/client/held-mail/HeldMailList";
import { getClientSession } from "@/lib/auth/session";
import { listHeldMailPage, type HeldMailView } from "@/lib/db/held-mail";
import { HELD_COPY, heldSummary } from "@/lib/mail/held";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Held mail" };

const viewSchema = z.enum(["waiting", "closed"]).catch("waiting");

export default async function HeldMailPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; page?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant } = session.data;
  const admin = getAdminSupabase();
  if (!admin) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const params = await searchParams;
  const view: HeldMailView = viewSchema.parse(params.view);
  const requested = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const timeZone = tenant.timezone ?? "Asia/Manila";

  const page = await listHeldMailPage(admin, { tenantId: tenant.id, view, page: requested });
  if (!page.ok) {
    return <ClientPageFailure error={page.error} tenantId={tenant.id} module="mail" />;
  }

  const data = page.data;
  const href = (index: number) =>
    `/held-mail?view=${view}${index > 1 ? `&page=${index}` : ""}`;
  if (requested > data.pages) redirect(href(data.pages));

  const summary = heldSummary(data.waitingCount, data.oldestHeldAt, timeZone);

  return (
    <>
      <PageHeader
        title={HELD_COPY.pageTitle}
        description={HELD_COPY.pageDescription}
        info={
          <InfoPopover
            title={HELD_COPY.pageTitle}
            label="Held mail"
            body="A held message was received for your business but not forwarded. Open it to read it, try it again, or close it so it is never sent."
          />
        }
      />

      <nav className="mb-3 flex flex-wrap items-center justify-between gap-2" aria-label="Held mail">
        <ViewSwitcher
          label="Held mail views"
          items={[
            {
              value: "waiting",
              label: HELD_COPY.waiting,
              href: "/held-mail",
              isActive: view === "waiting",
            },
            {
              value: "closed",
              label: HELD_COPY.closed,
              href: "/held-mail?view=closed",
              isActive: view === "closed",
            },
          ]}
        />
      </nav>

      <p className="mb-3 text-sm tabular-nums wrap-anywhere text-ink">{summary}</p>

      <HeldMailList rows={data.items} view={view} timeZone={timeZone} />

      {data.pages > 1 && (
        <footer className="mt-3 flex justify-center text-xs">
          <Pagination page={data.page} pages={data.pages} href={href} label="Held mail pages" />
        </footer>
      )}
    </>
  );
}
