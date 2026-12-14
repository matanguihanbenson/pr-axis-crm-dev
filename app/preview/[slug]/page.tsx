import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppointmentWeek } from "@/components/client/AppointmentWeek";
import { ClientAppFrame } from "@/components/client/ClientAppFrame";
import { InboxList } from "@/components/client/InboxList";
import { PipelineBoard } from "@/components/client/PipelineBoard";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { reviewTokenMatches } from "@/lib/auth/review-token";
import { getAdminSession } from "@/lib/auth/session";
import { EMPTY_CLIENT_NAV_BADGES } from "@/lib/db/nav-badges";
import { getTenantPreview } from "@/lib/db/preview";
import { AppError } from "@/lib/errors";
import { MODULES } from "@/lib/modules";
import { getServerSupabase } from "@/lib/supabase/server";
import { defaultBrandColor, modeLabels, themeLabels } from "@/lib/themes";

export const metadata: Metadata = { title: "Preview" };

export default async function TenantPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const session = await getAdminSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} />;

  const { slug } = await params;
  const { token } = await searchParams;

  const preview = await getTenantPreview(supabase, slug);
  if (!preview.ok) return <ErrorBox error={preview.error} />;
  if (!preview.data) notFound();

  const { tenant, enabledModuleIds, threads, stages, cards, contacts, appointments, weekStart } =
    preview.data;

  if (!reviewTokenMatches(tenant.review_token, token)) {
    return (
      <ErrorBox
        error={
          new AppError("CRM_UNAUTHORIZED", {
            detail: { reason: "The review token does not match this tenant.", slug },
          })
        }
      />
    );
  }

  const enabled = new Set(enabledModuleIds);
  const modules = MODULES.filter((module) => enabled.has(module.id));
  const names = new Map(contacts.map((contact) => [contact.id, contact.name]));

  return (
    <ClientAppFrame
      tenant={tenant}
      businesses={[]}
      email={session.data.email}
      name={session.data.profile.full_name ?? undefined}
      enabledModuleIds={enabledModuleIds}
      // The preview is the admin's view of a tenant surface, and an admin is not
      // a member of the tenant, so it carries no unread counts.
      badges={EMPTY_CLIENT_NAV_BADGES}
      notifications={[]}
      canWrite={false}
    >
      <div className="mb-4 rounded-card border border-warn/30 bg-warn/5 px-4 py-3">
        <h1 className="text-sm font-medium wrap-anywhere text-ink">{tenant.business_name} · Preview, not live.</h1>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader title="Branding" />
          <CardBody>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs text-muted">Logo</dt>
                <dd className="mt-0.5 text-sm">
                  {tenant.logo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={tenant.logo_url}
                      alt={`${tenant.business_name} logo`}
                      width={48}
                      height={48}
                      className="h-12 w-12 rounded-control object-contain"
                    />
                  ) : (
                    <span className="text-muted">No logo yet.</span>
                  )}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted">Brand color</dt>
                <dd className="mt-0.5 flex items-center gap-2 text-sm">
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 rounded-full border border-hairline"
                    style={{ backgroundColor: tenant.brand_color ?? defaultBrandColor }}
                  />
                  <code className="font-mono text-xs text-ink">
                    {tenant.brand_color ?? defaultBrandColor}
                  </code>
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted">Theme</dt>
                <dd className="mt-0.5 text-sm text-ink">{themeLabels[tenant.theme]}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted">Mode</dt>
                <dd className="mt-0.5 text-sm text-ink">{modeLabels[tenant.mode]}</dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Modules" />
          <CardBody>
            <ul className="divide-y divide-hairline">
              {modules.map((module) => (
                <li key={module.id} className="flex items-start justify-between gap-3 py-2 first:pt-0">
                  <div className="min-w-0">
                    <p className="text-sm text-ink">{module.name}</p>
                    <p className="mt-0.5 text-xs text-muted">{module.description}</p>
                  </div>
                  {module.alwaysOn ? (
                    <span className="shrink-0 text-[0.6875rem] text-muted">Always on</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>

        {enabled.has("instant_reply") ? (
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-ink">Inbox</h2>
            <InboxList threads={threads} />
          </section>
        ) : null}

        <section className="space-y-3">
          <h2 className="text-base font-semibold text-ink">Pipeline</h2>
          <PipelineBoard stages={stages} cards={cards} />
        </section>

        {enabled.has("appointment") ? (
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-ink">Calendar</h2>
            <AppointmentWeek
              weekStart={new Date(weekStart)}
              appointments={appointments}
              names={names}
              timeZone={tenant.timezone ?? undefined}
              readOnly
            />
          </section>
        ) : null}

        <Card>
          <CardHeader title="Booking page" />
          <CardBody className="space-y-2">
            <p className="text-sm text-muted">
              This is the page customers see when they book with {tenant.business_name}.
            </p>
            <a
              href={`/booking/${tenant.slug}?test=1`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-accent underline-offset-2 hover:underline"
            >
              Open the booking page in test mode
            </a>
          </CardBody>
        </Card>
      </div>
    </ClientAppFrame>
  );
}
