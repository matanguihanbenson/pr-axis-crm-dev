import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Pagination } from "@/components/shared/Pagination";
import { z } from "zod";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Button } from "@/components/ui/Button";
import { Settings2 } from "lucide-react";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { ReviewsContent } from "@/components/client/reviews/ReviewsContent";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getReviewsContent, listServedUnasked, REVIEW_PAGE_SIZE } from "@/lib/db/reviews";
import { getServerSupabase } from "@/lib/supabase/server";
import { info as reviewInfo } from "@/features/review_request/info";

export const metadata: Metadata = { title: "Reviews" };

const tabSchema = z.enum(["all", "answered", "waiting"]).catch("all");

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; view?: string; page?: string }>;
}) {
  const params = await searchParams;
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const { tenant, role } = session.data;
  const canWrite = can(role, "settings.write");
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;
  }

  await requireFeatureEnabled(tenant.id, "review_request", "reviews");

  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const tab = tabSchema.parse(params.tab);
  const view = z.enum(["received", "requests", "ask"]).catch(params.tab ? "requests" : "received").parse(params.view);
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const [content, unasked] = await Promise.all([
    getReviewsContent(supabase, tenant.id, tab, timeZone, new Date(), view, page),
    view === "ask" ? listServedUnasked(supabase, tenant.id, new Date(), page) : { ok: true as const, data: [], total: 0 },
  ]);
  if (!content.ok)
    return <ClientPageFailure error={content.error} tenantId={tenant.id} module="review_request" />;
  if (!unasked.ok)
    return <ClientPageFailure error={unasked.error} tenantId={tenant.id} module="review_request" />;
  const { counts, receivedTotal } = content.data;
  const total = view === "received" ? receivedTotal
    : view === "ask" ? (unasked.total ?? 0)
    : counts[tab === "all" ? "asked" : tab];
  const pages = Math.ceil(total / REVIEW_PAGE_SIZE);
  const href = (index: number) =>
    `/reviews?view=${view}${view === "requests" ? `&tab=${tab}` : ""}&page=${index}`;
  if (page > 1 && page > pages) redirect(href(Math.max(1, pages)));

  return (
    <>
      <PageHeader
        title="Reviews"
        actions={canWrite ? <Button size="sm" href="/settings?tab=email" icon={<Settings2 aria-hidden />}>Review settings</Button> : undefined}
        description="Who you asked for a review, and who followed through."
        info={<InfoPopover title={reviewInfo.title} label="Reviews" body={reviewInfo.body} />}
      />

      <nav className="mb-3 flex flex-wrap items-center justify-between gap-2" aria-label="Reviews">
        <ViewSwitcher label="Review views" items={[
          { value: "received", label: "Received", href: "/reviews", isActive: view === "received" },
          { value: "requests", label: "Requests", href: "/reviews?view=requests", isActive: view === "requests" },
          { value: "ask", label: "Ask for reviews", href: "/reviews?view=ask", isActive: view === "ask" },
        ]} />
      </nav>
      <ReviewsContent
        view={view}
        data={content.data}
        timeZone={timeZone}
        reviewLink={tenant.review_link}
        canWrite={canWrite}
        unasked={unasked.data}
        canAsk={can(role, "contacts.write")}
      />
      {pages > 1 && (
        <footer className="mt-3 flex justify-center text-xs">
          <Pagination page={page} pages={pages} href={href} />
        </footer>
      )}
    </>
  );
}
