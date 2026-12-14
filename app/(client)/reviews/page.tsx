import type { Metadata } from "next";
import { z } from "zod";
import { DetailTabs } from "@/components/shared/DetailTabs";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { ReviewsContent } from "@/components/client/reviews/ReviewsContent";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getReviewsContent, listServedUnasked, REVIEW_TABS, tabLabel } from "@/lib/db/reviews";
import { getServerSupabase } from "@/lib/supabase/server";
import { info as reviewInfo } from "@/features/review_request/info";

export const metadata: Metadata = { title: "Reviews" };

const tabSchema = z.enum(["all", "answered", "waiting"]).catch("all");

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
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

  const tab = tabSchema.parse(params.tab);
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const [content, unasked] = await Promise.all([
    getReviewsContent(supabase, tenant.id, tab, timeZone),
    listServedUnasked(supabase, tenant.id),
  ]);
  if (!content.ok)
    return <ClientPageFailure error={content.error} tenantId={tenant.id} module="review_request" />;
  if (!unasked.ok)
    return <ClientPageFailure error={unasked.error} tenantId={tenant.id} module="review_request" />;

  const { counts } = content.data;

  return (
    <>
      <PageHeader
        title="Reviews"
        description="Who you asked for a review, and who followed through."
        info={<InfoPopover title={reviewInfo.title} label="Reviews" body={reviewInfo.body} />}
      />

      {counts.asked > 0 ? (
        <div className="mb-4">
          <DetailTabs
            active={tab}
            basePath="/reviews"
            tabs={REVIEW_TABS.map((entry) => ({
              value: entry.value,
              label: tabLabel(entry.value, counts[entry.value === "all" ? "asked" : entry.value]),
            }))}
          />
        </div>
      ) : null}

      <ReviewsContent
        data={content.data}
        timeZone={timeZone}
        reviewLink={tenant.review_link}
        canWrite={canWrite}
        unasked={unasked.data}
        canAsk={can(role, "contacts.write")}
      />

      {role === "client_user" ? (
        <p className="mt-3 text-xs text-muted">
          Ask the business owner to change the review link or message wording.
        </p>
      ) : null}
    </>
  );
}
