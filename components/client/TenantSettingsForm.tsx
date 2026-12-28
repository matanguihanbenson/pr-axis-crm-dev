"use client";

import { Bell, Building2, ContactRound, Link2, Save, Tags } from "lucide-react";
import { useRouter } from "next/navigation";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { useRef, useState } from "react";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useSettingsDirty } from "@/components/client/SettingsTabs";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { updateSettingsAction } from "@/app/(client)/settings/actions";
import { EMPTY_SETTINGS_STATE, type SettingsState } from "@/lib/forms/states";
import type { Tenant } from "@/lib/db/types";
import { CURRENCY_OPTIONS, timezoneOptions } from "@/lib/onboarding-fields";
import { defaultBrandColor } from "@/lib/themes";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { TAX_SET_ASIDE_COPY } from "@/lib/tax-set-aside";
import { DEFAULT_WORK_WORD, WORK_WORD_OPTIONS, WORK_WORD_SENTENCE } from "@/lib/visit-words";

type BusinessDetailsValues = {
  businessName: string;
  currencyCode: string;
  hourlyRate: string;
  taxPercent: string;
  timezone: string;
  businessAddress: string;
  logoUrl: string;
};

export function TenantSettingsForm({
  tenant,
  canWrite,
  bookingEnabled,
  taxPercent,
}: {
  tenant: Tenant;
  /** The share set aside for tax, or null when the field is empty. */
  taxPercent: number | null;
  canWrite: boolean;
  /** The booking module is on, so its public page opens and its link is worth showing. */
  bookingEnabled: boolean;
}) {
  const toast = useToast();
  const router = useRouter();
  const [state, setState] = useState<SettingsState>(EMPTY_SETTINGS_STATE);
  const [dirty, setDirty] = useState(false);
  const [values, setValues] = useState<BusinessDetailsValues>(() => ({
    businessName: tenant.business_name,
    currencyCode: tenant.currency_code ?? "",
    hourlyRate:
      tenant.hourly_rate_cents == null ? "" : (tenant.hourly_rate_cents / 100).toFixed(2),
    taxPercent: taxPercent == null ? "" : String(taxPercent),
    timezone: tenant.timezone ?? "",
    businessAddress: tenant.business_address ?? "",
    logoUrl: tenant.logo_url ?? "",
  }));
  useSettingsDirty("business", dirty);
  const serverFields = useRef<Record<string, string>>({});
  const serverResult = useRef<SettingsState>(EMPTY_SETTINGS_STATE);
  const { isPending: pending, mutate, value: optimistic } = useOptimisticSave<
    BusinessDetailsValues,
    FormData
  >({
    value: values,
    loading: "Saving the settings…",
    action: async (next, formData) => {
      const result = await updateSettingsAction(EMPTY_SETTINGS_STATE, formData);
      serverFields.current = result.fields ?? {};
      serverResult.current = result;
      return result.error ? { error: result.error } : { error: null, value: next };
    },
    onSuccess: (saved) => {
      setValues(saved);
      setState(serverResult.current);
      setDirty(false);
      toast.show(TOAST_COPY.settingsSaved());
      router.refresh();
    },
    onError: (error) => {
      setState({ error, notice: null, fields: serverFields.current });
      toast.show(toastFailed("save your settings", error));
    },
  });

  function setField<K extends keyof BusinessDetailsValues>(key: K, value: BusinessDetailsValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setDirty(true);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || pending) return;
    mutate(values, new FormData(event.currentTarget));
  }

  const fieldError = (key: string) => state.fields[key];
  const zones = timezoneOptions();
  const timezoneList = optimistic.timezone && !zones.includes(optimistic.timezone)
    ? [optimistic.timezone, ...zones]
    : zones;
  const timezoneChoices = [
    ...(tenant.timezone ? [] : [{ value: "", label: "Not set" }]),
    ...timezoneList.map((zone) => ({ value: zone, label: zone })),
  ];
  const currentCurrency = optimistic.currencyCode;
  const knownCurrency = CURRENCY_OPTIONS.some((option) => option.value === currentCurrency);
  const currencyChoices = [
    ...(tenant.currency_code ? [] : [{ value: "", label: "Not set" }]),
    ...(currentCurrency && !knownCurrency ? [{ value: currentCurrency, label: currentCurrency }] : []),
    ...CURRENCY_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
  ];

  return (
    <form onSubmit={submit} onChange={() => setDirty(true)} className="min-w-0 space-y-3 [&_input]:scroll-mb-24">
      <section className="grid min-w-0 gap-3 xl:grid-cols-2">
        <fieldset id="business-details" disabled={!canWrite} className="min-w-0 scroll-mt-36 md:scroll-mt-24 xl:col-span-2">
          <legend className="sr-only">Business details</legend>
          <Card>
            <CardHeader
              icon={<Building2 aria-hidden className="size-4" />}
              title="Business details"
              description="What your customers see on messages and your booking page."
              info={
                <InfoPopover
                  title="Business details"
                  label="Business details"
                  body="Your business name appears in messages and on the booking page. The contact details are how pr-axis reaches you if something needs your decision."
                  align="end"
                />
              }
            />
            <CardBody className="grid items-end gap-3 border-t border-hairline sm:grid-cols-2 lg:grid-cols-3">
              <Input
                label="Business name"
                id="businessName"
                name="businessName"
                required
                value={optimistic.businessName}
                onChange={(event) => setField("businessName", event.target.value)}
                error={fieldError("businessName")}
              />
              <Input
                label="Location"
                id="businessAddress"
                name="businessAddress"
                value={optimistic.businessAddress}
                onChange={(event) => setField("businessAddress", event.target.value)}
                maxLength={200}
                hint="Your business address, shown on your booking page."
                error={fieldError("businessAddress")}
              />
              <Input
                label="Logo"
                id="logoUrl"
                name="logoUrl"
                type="url"
                value={optimistic.logoUrl}
                onChange={(event) => setField("logoUrl", event.target.value)}
                placeholder="https://"
                hint="Shown on your booking page and in messages."
                error={fieldError("logoUrl")}
              />
              <Select
                label="Currency"
                id="currencyCode"
                name="currencyCode"
                value={optimistic.currencyCode}
                options={currencyChoices}
                hint="Used for invoices and money totals."
                error={fieldError("currencyCode")}
                onChange={(next) => setField("currencyCode", next)}
              />
              <Input
                label="Hourly rate"
                id="hourlyRate"
                name="hourlyRate"
                value={optimistic.hourlyRate}
                onChange={(event) => setField("hourlyRate", event.target.value)}
                inputMode="decimal"
                placeholder="0.00"
                hint={`In ${optimistic.currencyCode || "your currency"} per hour. Leave it empty to show no value on tracked time.`}
                error={fieldError("hourlyRate")}
              />
              <Input
                label={TAX_SET_ASIDE_COPY.label}
                id="taxPercent"
                name="taxPercent"
                value={optimistic.taxPercent}
                onChange={(event) => setField("taxPercent", event.target.value)}
                inputMode="numeric"
                placeholder="0"
                hint={TAX_SET_ASIDE_COPY.hint}
                error={fieldError("taxPercent")}
              />
              <Select
                label="Time zone"
                id="timezone"
                name="timezone"
                value={optimistic.timezone}
                options={timezoneChoices}
                hasSearch
                hint="Sets the clock for business hours, due dates and bookings."
                error={fieldError("timezone")}
                onChange={(next) => setField("timezone", next)}
              />
              <Input
                label="Brand color"
                id="brandColor"
                name="brandColor"
                defaultValue={tenant.brand_color ?? defaultBrandColor}
                hint="Used for small markers and the booking page."
                error={fieldError("brandColor")}
              />
            </CardBody>
          </Card>
        </fieldset>

        <fieldset disabled={!canWrite} className="min-w-0">
          <legend className="sr-only">Contact details</legend>
          <Card className="h-full">
            <CardHeader
              icon={<ContactRound aria-hidden className="size-4" />}
              title="Contact details"
              description="How pr-axis reaches you if something needs your decision."
            />
            <CardBody className="grid gap-3 border-t border-hairline sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              <section className="min-w-0 sm:col-span-2 xl:col-span-1 2xl:col-span-2">
                <Input
                  label="Contact name"
                  id="contactName"
                  name="contactName"
                  defaultValue={tenant.contact_name ?? ""}
                  error={fieldError("contactName")}
                />
              </section>
              <Input
                label="Contact email"
                id="contactEmail"
                name="contactEmail"
                type="email"
                defaultValue={tenant.contact_email ?? ""}
                error={fieldError("contactEmail")}
              />
              <PhoneInput
                className="min-w-0"
                label="Contact phone"
                id="contactPhone"
                name="contactPhone"
                defaultValue={tenant.contact_phone ?? ""}
                error={fieldError("contactPhone")}
              />
            </CardBody>
          </Card>
        </fieldset>

        <fieldset id="notifications" disabled={!canWrite} className="min-w-0 scroll-mt-36 md:scroll-mt-24">
          <legend className="sr-only">Notifications</legend>
          <Card className="h-full">
            <CardHeader
              icon={<Bell aria-hidden className="size-4" />}
              title="Notifications"
              description="Where alerts about a failed send or a broken connection go."
              info={
                <InfoPopover
                  title="Notifications"
                  label="Notifications"
                  body="When something needs you, the platform sends an email and a text to these addresses. Leave a field empty to turn that channel off."
                  align="end"
                />
              }
            />
            <CardBody className="grid gap-3 border-t border-hairline sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              <Input
                label="Alert email"
                id="notifyEmail"
                name="notifyEmail"
                type="email"
                defaultValue={tenant.notify_email ?? ""}
                error={fieldError("notifyEmail")}
              />
              <PhoneInput
                className="min-w-0"
                label="Alert phone"
                id="notifyPhone"
                name="notifyPhone"
                defaultValue={tenant.notify_phone ?? ""}
                error={fieldError("notifyPhone")}
              />
            </CardBody>
          </Card>
        </fieldset>

        <fieldset id="links" disabled={!canWrite} className="min-w-0 scroll-mt-36 md:scroll-mt-24">
          <legend className="sr-only">Links</legend>
          <Card className="h-full">
            <CardHeader
              icon={<Link2 aria-hidden className="size-4" />}
              title="Links"
              description="The booking page and review link used in your messages."
              info={
                <InfoPopover
                  title="Links"
                  label="Links"
                  body="Your booking link is where customers pick a time. Your review link is what they receive after a finished job. Both are included in the messages the system sends for you."
                  align="end"
                />
              }
            />
            <CardBody
              className={bookingEnabled
                ? "grid gap-3 border-t border-hairline sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2"
                : "border-t border-hairline pt-4"}
            >
              {bookingEnabled ? (
                <Input
                  label="Booking link"
                  id="bookingLink"
                  name="bookingLink"
                  defaultValue={tenant.booking_link ?? ""}
                  placeholder="https://"
                  error={fieldError("bookingLink")}
                />
              ) : (
                // The stored link stays when booking is off; the settings save
                // writes the field back, so it must still be submitted.
                <input type="hidden" name="bookingLink" value={tenant.booking_link ?? ""} />
              )}
              <Input
                label="Review link"
                id="reviewLink"
                name="reviewLink"
                defaultValue={tenant.review_link ?? ""}
                placeholder="https://"
                error={fieldError("reviewLink")}
              />
            </CardBody>
          </Card>
        </fieldset>

        <fieldset id="work-word" disabled={!canWrite} className="min-w-0 scroll-mt-36 md:scroll-mt-24">
          <legend className="sr-only">What do you call the work?</legend>
          <Card className="h-full">
            <CardHeader
              icon={<Tags aria-hidden className="size-4" />}
              title="What do you call the work?"
              description={WORK_WORD_SENTENCE}
            />
            <CardBody className="border-t border-hairline pt-4">
              <div className="flex flex-wrap gap-2">
                {WORK_WORD_OPTIONS.map((option) => (
                  <label
                    key={option.value}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-hairline px-3 text-sm text-ink has-[:checked]:border-accent has-[:checked]:bg-raised"
                  >
                    <input
                      type="radio"
                      name="workWord"
                      value={option.value}
                      defaultChecked={(tenant.work_word ?? DEFAULT_WORK_WORD) === option.value}
                      className="accent-accent"
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </CardBody>
          </Card>
        </fieldset>
      </section>

      <footer className="sticky bottom-0 z-10 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-card border border-hairline bg-surface px-4 py-2">
        {state.error ? (
          <p role="alert" className="text-xs text-danger">
            {state.error}
          </p>
        ) : null}
        {dirty && canWrite && !state.error ? (
          <p role="status" className="text-xs font-medium text-muted">Unsaved changes</p>
        ) : null}
        {!dirty && state.notice ? <p className="text-xs text-ok">{state.notice}</p> : null}
        {canWrite ? (
          <Button
            type="submit"
            className="ml-auto"
            icon={<Save aria-hidden className="size-4" />}
            variant="primary"
            disabled={pending}
          >
            {pending ? "Saving" : "Save settings"}
          </Button>
        ) : (
          <p className="text-xs text-muted">
            Only the business owner can change these settings.
          </p>
        )}
      </footer>
    </form>
  );
}
