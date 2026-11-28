"use client";

import { CopyButton } from "@/components/shared/CopyButton";
import type { Tenant } from "@/lib/db/types";
import { formatBusinessHours } from "@/lib/onboarding";
import { businessHoursFrom } from "@/lib/onboarding-fields";
import { defaultBrandColor, modeLabels, themeLabels } from "@/lib/themes";

function Dash() {
  return <span className="text-muted">-</span>;
}

function Value({ value }: { value: string | null }) {
  return value ? <span className="text-ink">{value}</span> : <Dash />;
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-hairline pt-4 first:border-0 first:pt-0">
      <h3 className="text-xs font-medium text-muted">{title}</h3>
      <dl className="mt-2.5 grid gap-x-6 gap-y-3 sm:grid-cols-2">{children}</dl>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-sm">{children}</dd>
    </div>
  );
}

function LinkValue({ value }: { value: string | null }) {
  if (!value) return <Dash />;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="break-all text-ink">{value}</span>
      <CopyButton value={value} label="Copy" />
    </span>
  );
}

/** The read-only rendering of a tenant, used by the details card and the review preview. */
export function TenantDetailsView({
  tenant,
  onboardingStatus,
}: {
  tenant: Tenant;
  onboardingStatus?: string;
}) {
  return (
    <div className="space-y-4">
      {onboardingStatus ? (
        <Group title="Onboarding">
          <Row label="Onboarding status">
            <span className="text-ink">{onboardingStatus}</span>
          </Row>
        </Group>
      ) : null}

      <Group title="Business and contact">
        <Row label="Business name">
          <Value value={tenant.business_name} />
        </Row>
        <Row label="Business address">
          <Value value={tenant.business_address} />
        </Row>
        <Row label="Business hours">
          <Value
            value={
              tenant.business_hours
                ? formatBusinessHours(businessHoursFrom(tenant.business_hours))
                : null
            }
          />
        </Row>
        <Row label="Timezone">
          <Value value={tenant.timezone} />
        </Row>
        <Row label="Business phone">
          <Value value={tenant.business_phone} />
        </Row>
        <Row label="Sending number">
          <Value value={tenant.phone_number} />
        </Row>
        <Row label="Contact name">
          <Value value={tenant.contact_name} />
        </Row>
        <Row label="Contact email">
          <Value value={tenant.contact_email} />
        </Row>
        <Row label="Contact phone">
          <Value value={tenant.contact_phone} />
        </Row>
      </Group>

      <Group title="Notifications">
        <Row label="Notify email">
          <Value value={tenant.notify_email} />
        </Row>
        <Row label="Notify phone">
          <Value value={tenant.notify_phone} />
        </Row>
      </Group>

      <Group title="Links">
        <Row label="Booking link">
          <LinkValue value={tenant.booking_link} />
        </Row>
      </Group>

      <Group title="Appearance">
        <Row label="Logo">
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
        </Row>
        <Row label="Message name">
          <Value value={tenant.message_name} />
        </Row>
        <Row label="Theme">
          <Value value={themeLabels[tenant.theme]} />
        </Row>
        <Row label="Mode">
          <Value value={modeLabels[tenant.mode]} />
        </Row>
        <Row label="Brand color">
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-4 w-4 shrink-0 rounded-full border border-hairline"
              style={{ backgroundColor: tenant.brand_color ?? defaultBrandColor }}
            />
            <code className="font-mono text-xs text-ink">
              {tenant.brand_color ?? defaultBrandColor}
            </code>
          </span>
        </Row>
      </Group>
    </div>
  );
}
