"use client";

import { Building2 } from "lucide-react";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { useActionState, useEffect, useState } from "react";
import { saveTenantSettings } from "@/app/(admin)/admin/clients/actions";
import { TenantDetailsView } from "@/components/admin/clients/TenantDetailsView";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field } from "@astryxdesign/core/Field";
import { Input, Select, fieldStatus } from "@/components/ui/Input";
import type { OnboardingState } from "@/lib/db/onboarding";
import type { Tenant } from "@/lib/db/types";
import { EMPTY_SETTINGS_STATE, type SettingsState } from "@/lib/forms/states";
import { formatBusinessHours } from "@/lib/onboarding";
import {
  DAYS,
  businessHoursFrom,
  timezoneOptions,
  type BusinessHours,
} from "@/lib/onboarding-fields";
import { defaultBrandColor, modeIds, modeLabels, themeIds, themeLabels } from "@/lib/themes";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

function HoursEditor({
  value,
  onChange,
}: {
  value: BusinessHours;
  onChange: (next: BusinessHours) => void;
}) {
  return (
    <div className="space-y-2">
      {DAYS.map(({ key, label }) => {
        const day = value[key];
        return (
          <div key={key} className="flex flex-wrap items-center gap-2">
            <span className="w-24 text-xs text-muted">{label}</span>
            <label className="flex items-center gap-1.5 text-xs text-ink">
              <input
                type="checkbox"
                checked={day.closed}
                onChange={(event) =>
                  onChange({ ...value, [key]: { ...day, closed: event.target.checked } })
                }
                className="h-3.5 w-3.5 accent-accent"
              />
              Closed
            </label>
            <input
              type="time"
              aria-label={`${label} opens`}
              value={day.open}
              disabled={day.closed}
              onChange={(event) => onChange({ ...value, [key]: { ...day, open: event.target.value } })}
              className="h-8 rounded-control border border-hairline bg-bg px-2 text-xs text-ink"
            />
            <input
              type="time"
              aria-label={`${label} closes`}
              value={day.close}
              disabled={day.closed}
              onChange={(event) =>
                onChange({ ...value, [key]: { ...day, close: event.target.value } })
              }
              className="h-8 rounded-control border border-hairline bg-bg px-2 text-xs text-ink"
            />
          </div>
        );
      })}
    </div>
  );
}

export function TenantOverviewCard({
  tenant,
  onboarding,
  serviceCount,
}: {
  tenant: Tenant;
  onboarding: OnboardingState;
  serviceCount: number;
}) {
  const [editing, setEditing] = useState(false);
  const [color, setColor] = useState(tenant.brand_color ?? defaultBrandColor);
  const [hours, setHours] = useState<BusinessHours>(businessHoursFrom(tenant.business_hours));
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(
    saveTenantSettings,
    EMPTY_SETTINGS_STATE,
  );
  const toast = useToast();

  useEffect(() => {
    if (state.notice) {
      setEditing(false);
      toast.show(TOAST_COPY.clientUpdated(tenant.business_name));
    }
    if (state.error) toast.show(toastFailed("save the client", state.error));
  }, [state, tenant.business_name, toast]);

  return (
    <Card>
      <CardHeader
        title="Client details"
        icon={<Building2 aria-hidden className="size-4" />}
        description="The company profile, contact details, onboarding, and the look of the client's app."
        info={
          <InfoPopover
            title="Client details"
            label="client details"
            body="These are the client's business details. They appear on the booking page and in the messages the system sends. The theme and the mode change how the client's app looks, only for that client."
          />
        }
        action={
          editing ? null : (
            <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )
        }
      />
      <CardBody className="border-t border-hairline">
        {state.notice ? <p className="mb-4 text-xs text-ok">{state.notice}</p> : null}

        {editing ? (
          <form action={formAction} className="space-y-5">
            <input type="hidden" name="tenantId" value={tenant.id} />
            <input type="hidden" name="businessHours" value={JSON.stringify(hours)} />

            <fieldset>
              <legend className="mb-3 text-xs font-medium text-muted">Business and contact</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Business name"
                  id="businessName"
                  name="businessName"
                  defaultValue={tenant.business_name}
                  error={state.fields.businessName}
                  required
                />
                <Input
                  label="Business address"
                  id="businessAddress"
                  name="businessAddress"
                  defaultValue={tenant.business_address ?? ""}
                  error={state.fields.businessAddress}
                />
                <PhoneInput
                  label="Business phone"
                  id="businessPhone"
                  name="businessPhone"
                  defaultValue={tenant.business_phone ?? ""}
                  error={state.fields.businessPhone}
                />
                <Select
                  label="Timezone"
                  id="timezone"
                  name="timezone"
                  options={timezoneOptions().map((zone) => ({ value: zone, label: zone }))}
                  defaultValue={tenant.timezone ?? "America/New_York"}
                  error={state.fields.timezone}
                />
                <Input
                  label="Contact name"
                  id="contactName"
                  name="contactName"
                  defaultValue={tenant.contact_name ?? ""}
                  error={state.fields.contactName}
                />
                <Input
                  label="Contact email"
                  id="contactEmail"
                  name="contactEmail"
                  type="email"
                  defaultValue={tenant.contact_email ?? ""}
                  error={state.fields.contactEmail}
                />
                <PhoneInput
                  label="Contact phone"
                  id="contactPhone"
                  name="contactPhone"
                  defaultValue={tenant.contact_phone ?? ""}
                  error={state.fields.contactPhone}
                />
              </div>
            </fieldset>

            <fieldset className="border-t border-hairline pt-5">
              <legend className="mb-1 text-xs font-medium text-muted">Business hours</legend>
              <p className="mb-3 text-xs text-muted">
                {formatBusinessHours(hours)}
              </p>
              <HoursEditor value={hours} onChange={setHours} />
              {state.fields.businessHours ? (
                <p className="mt-2 text-xs text-danger">{state.fields.businessHours}</p>
              ) : null}
            </fieldset>

            <fieldset className="border-t border-hairline pt-5">
              <legend className="mb-3 text-xs font-medium text-muted">Notifications</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Notify email"
                  id="notifyEmail"
                  name="notifyEmail"
                  type="email"
                  defaultValue={tenant.notify_email ?? ""}
                  error={state.fields.notifyEmail}
                />
                <PhoneInput
                  label="Notify phone"
                  id="notifyPhone"
                  name="notifyPhone"
                  defaultValue={tenant.notify_phone ?? ""}
                  error={state.fields.notifyPhone}
                />
              </div>
            </fieldset>

            <fieldset className="border-t border-hairline pt-5">
              <legend className="mb-3 text-xs font-medium text-muted">Links</legend>
              <Input
                label="Booking link"
                id="bookingLink"
                name="bookingLink"
                defaultValue={tenant.booking_link ?? ""}
                error={state.fields.bookingLink}
              />
            </fieldset>

            <fieldset className="border-t border-hairline pt-5">
              <legend className="mb-3 text-xs font-medium text-muted">Appearance</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Brand color"
                  inputID="brandColor"
                  status={fieldStatus(state.fields.brandColor)}
                  description={`A hex color, e.g. ${defaultBrandColor}.`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Brand color picker"
                      value={color}
                      onChange={(event) => setColor(event.target.value)}
                      className="h-10 w-12 rounded-control border border-hairline bg-bg"
                    />
                    <Input
                      label="Brand color"
                      isLabelHidden
                      id="brandColor"
                      name="brandColor"
                      value={color}
                      onChange={(event) => setColor(event.target.value)}
                      className="font-mono text-xs"
                      required
                    />
                  </span>
                </Field>
                <Input
                  label="Message name"
                  id="messageName"
                  name="messageName"
                  defaultValue={tenant.message_name ?? ""}
                  error={state.fields.messageName}
                />
                <Select
                  label="Theme"
                  id="theme"
                  name="theme"
                  options={themeIds.map((id) => ({ value: id, label: themeLabels[id] }))}
                  defaultValue={tenant.theme}
                  error={state.fields.theme}
                />
                <Field label="Mode" isGroupLabel inputID="mode" status={fieldStatus(state.fields.mode)}>
                  <div className="flex h-10 items-center gap-4 rounded-control border border-hairline bg-bg px-3">
                    {modeIds.map((id) => (
                      <label key={id} className="flex items-center gap-2 text-sm text-ink">
                        <input
                          type="radio"
                          name="mode"
                          value={id}
                          defaultChecked={tenant.mode === id}
                          className="h-3.5 w-3.5 accent-accent"
                        />
                        {modeLabels[id]}
                      </label>
                    ))}
                  </div>
                </Field>
              </div>
            </fieldset>

            {state.error ? (
              <p role="alert" className="text-xs text-danger">
                {state.error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 border-t border-hairline pt-4">
              <Button variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={pending}>
                {pending ? "Saving" : "Save"}
              </Button>
            </div>
          </form>
        ) : (
          <TenantDetailsView
            tenant={tenant}
            onboarding={onboarding}
            serviceCount={serviceCount}
          />
        )}
      </CardBody>
    </Card>
  );
}
