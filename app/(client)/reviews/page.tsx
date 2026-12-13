import type { Metadata } from "next";
import { Star } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { CopyButton } from "@/components/shared/CopyButton";
import { Button } from "@/components/ui/Button";
import { DataTable, parseSort, type Column } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import type { Contact } from "@/lib/db/types";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils/format";
import { listReviewRequests } from "@/features/review_request/server";
import { info as reviewInfo } from "@/features/review_request/info";

export const metadata: Metadata = { title: "Reviews" };

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; dir?: string }>;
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

  const requests = await listReviewRequests(supabase, tenant.id);
  if (!requests.ok)
    return <ClientPageFailure error={requests.error} tenantId={tenant.id} module="review_request" />;

  const columns: Column<Contact>[] = [
    { key: "name", header: "Customer", render: (row) => <span className="text-ink">{row.name}</span> },
    {
      key: "sent",
      header: "Requested",
      sortValue: (row) => row.review_link_sent_at ?? "",
      render: (row) => (
        <span className="text-muted">{formatDateTime(row.review_link_sent_at, tenant.timezone ?? undefined)}</span>
      ),
    },
    {
      key: "result",
      header: "Review",
      render: (row) =>
        row.review_left ? <Badge tone="ok">Left a review</Badge> : <Badge tone="neutral">Waiting</Badge>,
    },
  ];

  return (
    <>
      <PageHeader
        title="Reviews"
        description="Who you asked for a review, and who followed through."
        info={<InfoPopover title={reviewInfo.title} label="Reviews" body={reviewInfo.body} />}
      />

      <Card className="mb-4">
        <CardHeader
          title="Your Google review link"
          description="This is the link customers receive after a finished job."
        />
        <CardBody className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          {tenant.review_link ? (
            <>
              <a
                href={tenant.review_link}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 break-all text-sm text-accent hover:underline"
              >
                {tenant.review_link}
              </a>
              <CopyButton value={tenant.review_link} />
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted">
                No review link is set, so no customer gets a review request.
                {canWrite ? null : " Ask the business owner to add it in Settings."}
              </p>
              {canWrite ? (
                <Button size="sm" variant="secondary" href="/settings">
                  Add your review link
                </Button>
              ) : null}
            </div>
          )}
        </CardBody>
      </Card>

      <DataTable
        columns={columns}
        rows={requests.data}
        getRowKey={(row) => row.id}
        sort={parseSort(params, null)}
        sortBasePath="/reviews"
        sortParams={params}
        empty={
          <EmptyState
            icon={Star}
            title="No review requests yet"
            description="Mark a job as done in Calendar and the request goes out automatically, with a reminder on day 1 and day 3."
          />
        }
      />

      {role === "client_user" ? (
        <p className="mt-3 text-xs text-muted">
          Ask the business owner to change the review link or message wording.
        </p>
      ) : null}
    </>
  );
}
