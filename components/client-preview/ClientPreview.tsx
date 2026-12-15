"use client";

import { useState, type ReactNode } from "react";
import { Columns3 } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { Badge } from "@/components/ui/Badge";
import { businessHoursFrom } from "@/lib/onboarding-fields";
import { formatBusinessHours } from "@/lib/onboarding";
import { MODULES } from "@/lib/modules";
import { defaultBrandColor, modeLabels, themeLabels } from "@/lib/themes";
import type { ClientPreviewDisplay } from "@/lib/db/client-preview";

const SAMPLE_CONTACTS = [
  { name: "Sample Customer 1", phone: "(555) 010-1001" },
  { name: "Sample Customer 2", phone: "(555) 010-1002" },
  { name: "Sample Customer 3", phone: "(555) 010-1003" },
];

const SAMPLE_THREADS = [
  {
    name: "Sample Customer 1",
    channel: "Text",
    body: "Sample message: I would like to ask about your services.",
    status: "Delivered",
  },
  {
    name: "Sample Customer 2",
    channel: "Email",
    body: "Sample message: thank you for the update.",
    status: "Sent",
  },
];

const SAMPLE_APPOINTMENTS = [
  { name: "Sample Customer 1", when: "Tomorrow at 9:00 AM" },
  { name: "Sample Customer 2", when: "Friday at 2:00 PM" },
];

type SectionId = "branding" | "pipeline" | "inbox" | "calendar" | "booking";

function SampleSection({ title, children }: { title: string; children: ReactNode }) {
  const headingId = `preview-${title.toLowerCase()}-heading`;
  return (
    <section className="space-y-3" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-semibold text-ink">
          {title}
        </h2>
        <Badge tone="warn">Sample data</Badge>
      </div>
      {children}
    </section>
  );
}

export function ClientPreview({
  tenant,
  enabledModuleIds,
  stages,
}: {
  tenant: ClientPreviewDisplay;
  enabledModuleIds: string[];
  stages: string[];
}) {
  const enabled = new Set(enabledModuleIds);
  const modules = MODULES.filter((module) => enabled.has(module.id));
  const sections: Array<{ id: SectionId; label: string }> = [
    { id: "branding", label: "Branding" },
    { id: "pipeline", label: "Pipeline" },
    ...(enabled.has("instant_reply") ? [{ id: "inbox" as const, label: "Inbox" }] : []),
    ...(enabled.has("appointment") ? [{ id: "calendar" as const, label: "Calendar" }] : []),
    ...(enabled.has("booking_page") ? [{ id: "booking" as const, label: "Booking" }] : []),
  ];
  const [active, setActive] = useState<SectionId>("branding");

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Preview sections"
        className="flex flex-wrap gap-1 border-b border-hairline pb-2"
      >
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            role="tab"
            aria-selected={active === section.id}
            onClick={() => setActive(section.id)}
            className={`rounded-control px-3 py-1.5 text-sm transition-colors ${
              active === section.id
                ? "bg-raised text-ink"
                : "text-muted hover:bg-raised/60 hover:text-ink"
            }`}
          >
            {section.label}
          </button>
        ))}
      </div>

      {active === "branding" ? (
        <Card>
          <CardHeader
            title="Branding"
            description="Your saved branding and the modules switched on for this account."
          />
          <CardBody className="space-y-5">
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
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-xs text-muted">Business hours</dt>
                <dd className="mt-0.5 text-sm text-ink">
                  {tenant.business_hours
                    ? formatBusinessHours(businessHoursFrom(tenant.business_hours))
                    : "Not set yet."}
                </dd>
              </div>
            </dl>

            <div>
              <h3 className="text-sm font-medium text-ink">Modules on this account</h3>
              <ul className="mt-2 divide-y divide-hairline rounded-control border border-hairline">
                {modules.map((module) => (
                  <li key={module.id} className="px-3 py-2.5">
                    <p className="text-sm text-ink">{module.name}</p>
                    <p className="mt-0.5 text-xs text-muted">{module.description}</p>
                  </li>
                ))}
              </ul>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {active === "pipeline" ? (
        <SampleSection title="Pipeline">
          {stages.length === 0 ? (
            <EmptyState compact icon={Columns3} title="No pipeline stages set up yet." />
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              {stages.map((stage, stageIndex) => (
                <Card key={stage}>
                  <CardHeader title={stage} />
                  <CardBody className="space-y-2 pt-3">
                    {SAMPLE_CONTACTS.filter((_, index) => index % stages.length === stageIndex).map(
                      (contact) => (
                        <div
                          key={contact.name}
                          className="rounded-control border border-hairline bg-raised p-2.5"
                        >
                          <p className="text-sm font-medium text-ink">{contact.name}</p>
                          <p className="mt-0.5 text-[0.6875rem] text-muted">{contact.phone}</p>
                        </div>
                      ),
                    )}
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </SampleSection>
      ) : null}

      {active === "inbox" ? (
        <SampleSection title="Inbox">
          <Card>
            <ul className="divide-y divide-hairline">
              {SAMPLE_THREADS.map((thread) => (
                <li
                  key={thread.name}
                  className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium text-ink">{thread.name}</p>
                      <Badge tone="neutral">{thread.channel}</Badge>
                    </div>
                    <p className="mt-0.5 truncate text-sm text-muted">{thread.body}</p>
                  </div>
                  <span className="shrink-0 text-[0.6875rem] text-muted">{thread.status}</span>
                </li>
              ))}
            </ul>
          </Card>
        </SampleSection>
      ) : null}

      {active === "calendar" ? (
        <SampleSection title="Calendar">
          <Card>
            <ul className="divide-y divide-hairline">
              {SAMPLE_APPOINTMENTS.map((appointment) => (
                <li
                  key={appointment.name}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-ink">{appointment.name}</p>
                    <p className="text-xs text-muted">{appointment.when}</p>
                  </div>
                  <Badge tone="ok">Confirmed</Badge>
                </li>
              ))}
            </ul>
          </Card>
        </SampleSection>
      ) : null}

      {active === "booking" ? (
        <Card>
          <CardHeader
            title="Booking page"
            description="The public page customers use to book with this business."
          />
          <CardBody className="space-y-2">
            <a
              href={`/booking/${tenant.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-accent underline-offset-2 hover:underline"
            >
              Open the booking page
            </a>
            <p className="text-xs text-muted">Bookings made from this link are real.</p>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
