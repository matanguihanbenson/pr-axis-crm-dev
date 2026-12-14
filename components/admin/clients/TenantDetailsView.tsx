"use client";

import { useState } from "react";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { BusinessHoursTimeline } from "@/components/admin/clients/BusinessHoursTimeline";
import { CopyButton } from "@/components/shared/CopyButton";
import type { OnboardingState, OnboardingStep } from "@/lib/db/onboarding";
import type { Tenant } from "@/lib/db/types";
import { ONBOARDING_STEP_LABEL, onboardingStatusLabel } from "@/lib/onboarding";
import { businessHoursFrom } from "@/lib/onboarding-fields";
import { defaultBrandColor, modeLabels, themeLabels } from "@/lib/themes";
import { formatDate } from "@/lib/utils/format";

const TABS = [
  { value: "company", label: "Company" },
  { value: "contact", label: "Contact" },
  { value: "onboarding", label: "Onboarding" },
  { value: "appearance", label: "Appearance" },
] as const;

type DetailsTab = (typeof TABS)[number]["value"];

function Dash() {
  return <span className="text-muted">-</span>;
}

function Value({ value }: { value: string | null }) {
  return value ? <span className="text-ink">{value}</span> : <Dash />;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 wrap-anywhere text-sm">{children}</dd>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-hairline pt-4 first:border-0 first:pt-0">
      <h3 className="text-sm font-medium text-ink">{title}</h3>
      <div className="mt-2.5">{children}</div>
    </section>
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

function CompanyLogo({ tenant }: { tenant: Tenant }) {
  if (tenant.logo_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={tenant.logo_url}
        alt={`${tenant.business_name} logo`}
        className="h-20 w-20 shrink-0 rounded-card border border-hairline bg-surface object-contain p-1"
      />
    );
  }
  const initial = tenant.business_name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      aria-label={`${tenant.business_name} logo placeholder`}
      className="flex h-20 w-20 shrink-0 items-center justify-center rounded-card border border-hairline bg-raised text-2xl font-semibold text-muted"
    >
      {initial}
    </span>
  );
}

function CompanyTab({ tenant }: { tenant: Tenant }) {
  const hours = businessHoursFrom(tenant.business_hours);
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <CompanyLogo tenant={tenant} />
        <div className="min-w-0 flex-1 wrap-anywhere">
          <h3 className="text-base font-semibold leading-tight text-ink">
            {tenant.business_name}
          </h3>
          <p className="mt-1 text-sm text-muted">
            {tenant.business_address || "No business address yet."}
          </p>
          {tenant.business_phone ? (
            <p className="mt-0.5 text-sm text-muted">{tenant.business_phone}</p>
          ) : null}
          <p className="mt-0.5 text-sm text-muted">{tenant.timezone ?? "Timezone not set"}</p>
          <p className="mt-0.5 text-sm text-muted">
            Sending number {tenant.phone_number ?? "-"}
          </p>
        </div>
      </div>

      <Group title="Business hours">
        <BusinessHoursTimeline hours={hours} />
      </Group>
    </div>
  );
}

function ContactTab({ tenant }: { tenant: Tenant }) {
  return (
    <div className="space-y-5">
      <Group title="Contact">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <Row label="Contact name">
            <Value value={tenant.contact_name} />
          </Row>
          <Row label="Contact email">
            <Value value={tenant.contact_email} />
          </Row>
          <Row label="Contact phone">
            <Value value={tenant.contact_phone} />
          </Row>
          <Row label="Booking link">
            <LinkValue value={tenant.booking_link} />
          </Row>
        </dl>
      </Group>

      <Group title="Notifications">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <Row label="Notify email">
            <Value value={tenant.notify_email} />
          </Row>
          <Row label="Notify phone">
            <Value value={tenant.notify_phone} />
          </Row>
        </dl>
      </Group>
    </div>
  );
}

function OnboardingTab({
  tenant,
  onboarding,
  serviceCount,
}: {
  tenant: Tenant;
  onboarding: OnboardingState;
  serviceCount: number;
}) {
  const stepsDone = onboarding.steps.filter((step) => step.completedAt).length;
  const progress = Math.round((stepsDone / onboarding.steps.length) * 100);
  const hours = businessHoursFrom(tenant.business_hours);
  const hasHours = Object.values(hours).some((day) => !day.closed);
  const checklist = [
    { label: "Logo uploaded", done: Boolean(tenant.logo_url) },
    { label: "Business address added", done: Boolean(tenant.business_address) },
    { label: "Business hours set", done: hasHours },
    { label: "Services added", done: serviceCount > 0 },
    { label: "Booking link added", done: Boolean(tenant.booking_link) },
    { label: "Contact email on file", done: Boolean(tenant.contact_email) },
  ];
  const missing = checklist.filter((item) => !item.done);
  const invite = onboarding.invite;
  const expired = invite ? new Date(invite.expiresAt).getTime() < Date.now() : false;

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">Status</span>
            <span className="text-sm text-ink">
              {onboardingStatusLabel(tenant.status, onboarding.status)}
            </span>
          </div>
          <span className="text-xs tabular-nums text-muted">
            {stepsDone} of {onboarding.steps.length} steps done
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/10">
          <div
            className="h-full rounded-full bg-accent transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <Group title="Still needed">
        {missing.length === 0 ? (
          <p className="text-sm text-ok">Nothing is missing from the profile.</p>
        ) : (
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {missing.map((item) => (
              <li key={item.label} className="flex items-center gap-2 text-sm text-muted">
                <span aria-hidden="true">○</span>
                {item.label}
              </li>
            ))}
          </ul>
        )}
      </Group>

      <Group title="Timeline">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
          <Row label="Link sent">
            {onboarding.sentAt ? formatDate(onboarding.sentAt) : <Dash />}
          </Row>
          <Row label="First opened">
            {onboarding.openedAt ? formatDate(onboarding.openedAt) : <Dash />}
          </Row>
          <Row label="Submitted">
            {onboarding.submittedAt ? formatDate(onboarding.submittedAt) : <Dash />}
          </Row>
        </dl>
      </Group>

      <Group title="Steps">
        <ul className="space-y-1.5">
          {onboarding.steps.map((step) => (
            <li key={step.step} className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`flex items-center gap-2 text-sm ${
                  step.completedAt ? "text-ink" : "text-muted"
                }`}
              >
                <span aria-hidden="true" className={step.completedAt ? "text-ok" : "text-muted"}>
                  {step.completedAt ? "✓" : "○"}
                </span>
                {ONBOARDING_STEP_LABEL[step.step as OnboardingStep]}
              </span>
              {step.completedAt ? (
                <span className="text-xs text-muted">{formatDate(step.completedAt)}</span>
              ) : null}
            </li>
          ))}
        </ul>
      </Group>

      <Group title="Link and code">
        <div className="space-y-2">
          <div className="rounded-control border border-hairline bg-raised p-3">
            <p className="text-xs text-muted">Onboarding link</p>
            <p className="mt-1 break-all text-sm text-ink">{onboarding.link}</p>
            <div className="mt-2">
              <CopyButton value={onboarding.link} />
            </div>
          </div>
          <div className="rounded-control border border-hairline bg-raised p-3">
            <p className="text-xs text-muted">Access code</p>
            {invite ? (
              <>
                <p className="mt-1 font-mono text-lg tracking-widest text-ink">{invite.code}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <CopyButton value={invite.code} label="Copy code" />
                  <span className={`text-xs ${expired ? "text-danger" : "text-muted"}`}>
                    {expired ? "Expired on" : "Expires on"} {formatDate(invite.expiresAt)}
                  </span>
                </div>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted">No live code. Regenerate one on the Onboarding tab.</p>
            )}
          </div>
        </div>
      </Group>
    </div>
  );
}

function AppearanceTab({ tenant }: { tenant: Tenant }) {
  return (
    <div className="space-y-5">
      <Group title="Messages and theme">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <Row label="Message name">
            <Value value={tenant.message_name} />
          </Row>
          <Row label="Theme">{themeLabels[tenant.theme]}</Row>
          <Row label="Mode">{modeLabels[tenant.mode]}</Row>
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
        </dl>
      </Group>
    </div>
  );
}

/** The read-only Overview profile, split into one tab per section. */
export function TenantDetailsView({
  tenant,
  onboarding,
  serviceCount,
}: {
  tenant: Tenant;
  onboarding: OnboardingState;
  serviceCount: number;
}) {
  const [tab, setTab] = useState<DetailsTab>("company");

  return (
    <div>
      {/* Four sections do not fit a phone width, so the strip wraps instead of
          running off the card. */}
      <div className="min-w-0 max-md:[&_.astryx-tab-strip]:w-full max-md:[&_.astryx-tab-strip]:flex-wrap max-md:[&_.astryx-tab]:min-h-11">
        <TabList
          value={tab}
          onChange={(value) => setTab(value as DetailsTab)}
          aria-label="Client details sections"
          hasDivider
          size="sm"
        >
          {TABS.map((entry) => (
            <Tab key={entry.value} value={entry.value} label={entry.label} />
          ))}
        </TabList>
      </div>

      <div className="pt-5">
        {tab === "company" ? <CompanyTab tenant={tenant} /> : null}
        {tab === "contact" ? <ContactTab tenant={tenant} /> : null}
        {tab === "onboarding" ? (
          <OnboardingTab
            tenant={tenant}
            onboarding={onboarding}
            serviceCount={serviceCount}
          />
        ) : null}
        {tab === "appearance" ? <AppearanceTab tenant={tenant} /> : null}
      </div>
    </div>
  );
}
