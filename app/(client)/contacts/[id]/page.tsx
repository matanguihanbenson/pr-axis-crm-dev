import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";
import { notFound } from "next/navigation";
import { ContactDetailActions } from "@/components/client/ContactDetailActions";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession, getEnabledModuleIds } from "@/lib/auth/session";
import { getContact, getContactTimeline } from "@/lib/db/contacts";
import { listStages } from "@/lib/db/pipeline";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDateTime, formatRelative, sourceLabel } from "@/lib/utils/format";
import { info as coreInfo } from "@/features/core_crm/info";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ErrorBox error={session.error} />;

  const { tenant, role } = session.data;
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");
  const supabase = await getServerSupabase();
  if (!supabase) {
    return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode={role === "praxis_admin"} />;
  }

  const { id } = await params;
  const tenantId = tenant.id;
  const enabled = await getEnabledModuleIds(tenantId);

  const [contact, stages, timeline] = await Promise.all([
    getContact(supabase, tenantId, id),
    listStages(supabase, tenantId),
    getContactTimeline(supabase, tenantId, id, enabled),
  ]);

  if (!contact.ok) return <ErrorBox error={contact.error} showCode={role === "praxis_admin"} />;
  if (!contact.data) notFound();
  if (!stages.ok) return <ErrorBox error={stages.error} />;

  const record = contact.data;

  return (
    <>
      <div className="mb-2">
        <Link href="/contacts" className="text-xs text-muted hover:text-ink">
          Back to contacts
        </Link>
      </div>

      <PageHeader
        title={record.name}
        description={`${record.phone ?? "No phone"} · ${record.email ?? "No email"}`}
        info={<InfoPopover title="Contact record" label="Contact record" body={coreInfo.body} />}
        actions={
          <div className="flex items-center gap-2">
            <Badge tone="neutral">{record.stage}</Badge>
            <Badge tone="neutral">{sourceLabel(record.source)}</Badge>
            {record.replied ? <Badge tone="ok">Replied</Badge> : null}
            {record.deleted_at ? <Badge tone="warn">Deleted</Badge> : null}
          </div>
        }
      />

      <ContactDetailActions contact={record} stages={stages.data} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader title="Details" />
          <CardBody className="space-y-3 pt-3">
            <dl className="space-y-2 text-sm">
              {[
                ["Phone", record.phone ?? "None"],
                ["Email", record.email ?? "None"],
                ["Source", sourceLabel(record.source)],
                ["Last activity", formatRelative(record.last_activity_at)],
                ["Added", formatDateTime(record.created_at)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-3">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="min-w-0 break-words text-right text-sm text-ink">{value}</dd>
                </div>
              ))}
            </dl>

            {record.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 border-t border-hairline pt-3">
                {record.tags.map((tag) => (
                  <Badge key={tag}>{tag}</Badge>
                ))}
              </div>
            ) : null}

            {record.notes ? (
              <div className="border-t border-hairline pt-3">
                <p className="text-xs text-muted">Notes</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{record.notes}</p>
              </div>
            ) : null}
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="History"
            description="Every message, booking, and automation, oldest first."
          />
          <CardBody className="pt-3">
            {!timeline.ok ? (
              <ErrorBox error={timeline.error} />
            ) : timeline.data.length === 0 ? (
              <EmptyState
                icon={History}
                title="Nothing here yet"
                description="When a message goes out, a booking is made, or an automation runs, it appears here with the time and the result."
              />
            ) : (
              <ol className="space-y-3">
                {timeline.data.map((item) => (
                  <li key={item.id} className="flex gap-3">
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        item.failed ? "bg-danger" : "bg-ok"
                      }`}
                    />
                    <div className="min-w-0 flex-1 border-b border-hairline pb-3 last:border-b-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm text-ink">{item.title}</p>
                        <p className="text-[11px] text-muted">{formatDateTime(item.at)}</p>
                      </div>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-muted">
                        {item.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
