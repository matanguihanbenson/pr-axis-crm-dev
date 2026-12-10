import { notFound } from "next/navigation";
import { GuideViewRecorder } from "@/components/client/guides/GuideViewRecorder";
import { GuideVoteCard } from "@/components/client/guides/GuideVoteCard";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { GuideMarkdown } from "@/components/shared/GuideMarkdown";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { getClientSession } from "@/lib/auth/session";
import { getGuideVote, getPublishedGuide } from "@/lib/db/guides";
import { guideCategoryAnchor, guideViewSource } from "@/lib/guides";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";

export const metadata = { title: "Guide" };

export default async function GuidePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; session?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;

  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;

  const loaded = await getPublishedGuide(supabase, slug);
  if (!loaded.ok) return <ErrorBox error={loaded.error} />;
  if (!loaded.data) notFound();

  const guide = loaded.data;
  const vote = await getGuideVote(supabase, guide.slug, session.data.userId);
  const hasBody = guide.body.trim().length > 0;

  return (
    <>
      <GuideViewRecorder
        slug={guide.slug}
        source={guideViewSource(query.from)}
        sessionId={query.session ?? null}
      />

      <PageHeader
        title={guide.title}
        description={`Updated ${formatDate(guide.updated_at)}`}
        backHref="/support/guides"
        breadcrumbs={[
          { label: "Help centre", href: "/support/guides" },
          {
            label: guide.category,
            href: `/support/guides#${guideCategoryAnchor(guide.category)}`,
          },
          { label: guide.title },
        ]}
        badges={<Badge tone="neutral">{guide.category}</Badge>}
      />

      {hasBody ? (
        <article className="mb-6 max-w-3xl">
          <GuideMarkdown body={guide.body} />
        </article>
      ) : (
        <Card className="mb-6 max-w-3xl">
          <CardBody>
            <p className="text-sm text-muted">Guide coming soon.</p>
          </CardBody>
        </Card>
      )}

      {hasBody ? (
        <div className="mb-6 max-w-3xl">
          <GuideVoteCard
            slug={guide.slug}
            initialVote={vote.ok ? vote.data : null}
          />
        </div>
      ) : null}

      <Card className="max-w-3xl">
        <CardBody className="space-y-3">
          <p className="text-base font-semibold text-ink">Still need help?</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              href={`/support/new?category=${encodeURIComponent(guide.category)}`}
            >
              Submit a ticket
            </Button>
            <Button variant="secondary" href="/support/guides">
              Back to Help centre
            </Button>
          </div>
        </CardBody>
      </Card>
    </>
  );
}
