"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import {
  saveStepAction,
  submitOnboardingAction,
  uploadLogoAction,
  type StepSaveState,
} from "@/app/onboarding/actions";
import { Button } from "@/components/ui/Button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/Input";
import { FactList } from "@/components/shared/FactList";
import { Card, CardBody } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import {
  COPY_NOTE,
  DEFAULT_MESSAGE_COPY,
  HOURS_LATER_NOTE,
  INTEGRATIONS_LINE,
  STEP_KEYS,
  STEP_LABEL,
  SUBMIT_NOTICE,
  TOTAL_STEPS,
  defaultBusinessHours,
  firstIncompleteStep,
  nextStep,
  previousStep,
  type BrandStep,
  type BusinessStep,
  type ContactStep,
  type HoursStep,
  type ServicesStep,
  type StepAnswers,
  type StepCompletion,
  type StepKey,
  type StepperTenantDefaults,
} from "@/lib/onboarding-flow";
import { DAYS, TIMEZONE_NOT_SET, timezoneOptions } from "@/lib/onboarding-fields";
import { defaultBrandColor } from "@/lib/themes";

const SAVED_NOTICE = "Saved. You can close this page and come back any time.";

function initialBusiness(defaults: StepperTenantDefaults, saved: StepAnswers["business"]): BusinessStep {
  return (
    saved ?? {
      businessName: defaults.businessName,
      slug: defaults.slug,
      businessAddress: defaults.businessAddress,
      logoUrl: defaults.logoUrl,
    }
  );
}

function initialHours(defaults: StepperTenantDefaults, saved: StepAnswers["hours"]): HoursStep {
  return (
    saved ?? {
      timezone: defaults.timezone || "America/New_York",
      businessHours: defaultBusinessHours(),
    }
  );
}

export function OnboardingStepper({
  defaults,
  initialAnswers,
  initialCompletion,
  initialSubmitted,
}: {
  defaults: StepperTenantDefaults;
  initialAnswers: StepAnswers;
  initialCompletion: StepCompletion;
  initialSubmitted: boolean;
}) {
  const [business, setBusiness] = useState(() => initialBusiness(defaults, initialAnswers.business));
  const [hours, setHours] = useState<HoursStep>(() => initialHours(defaults, initialAnswers.hours));
  const [contact, setContact] = useState<ContactStep>(
    () =>
      initialAnswers.contact ?? {
        businessPhone: defaults.businessPhone,
        replyEmail: defaults.contactEmail,
        ownerName: defaults.contactName,
      },
  );
  const [services, setServices] = useState<ServicesStep>(
    () =>
      initialAnswers.services ?? {
        services: defaults.services,
        missedCallCopy: DEFAULT_MESSAGE_COPY.missedCallCopy,
        instantReplyCopy: DEFAULT_MESSAGE_COPY.instantReplyCopy,
      },
  );
  const [brand, setBrand] = useState<BrandStep>(
    () =>
      initialAnswers.brand ?? {
        brandColor: defaults.brandColor || defaultBrandColor,
        messageName: defaults.messageName,
      },
  );

  const firstStep = initialSubmitted ? "done" : firstIncompleteStep(initialCompletion);
  const [step, setStep] = useState<StepKey | "done">(firstStep);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(initialSubmitted);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(step);
  const [action, setAction] = useState<"continue" | "skip" | "save" | "submit">("continue");

  useEffect(() => {
    if (previous.current !== step) heading.current?.focus();
    previous.current = step;
  }, [step]);

  const stepNumber = step === "done" ? TOTAL_STEPS : STEP_KEYS.indexOf(step) + 1;

  function resetMessages(next: typeof action = "continue") {
    setAction(next);
    setError(null);
    setFields({});
    setNotice(null);
  }

  function applyError(result: StepSaveState) {
    setError(result.error);
    setFields(result.fields);
  }

  async function persist(key: StepKey, data: unknown): Promise<boolean> {
    const result = await saveStepAction(key, data);
    if (result.error) {
      applyError(result);
      return false;
    }
    return true;
  }

  async function saveCurrent(): Promise<"saved" | "failed"> {
    if (step === "done") return "saved";
    if (step === "business") {
      let logoUrl = business.logoUrl ?? "";
      if (logoFile) {
        const form = new FormData();
        form.set("logo", logoFile);
        const uploaded = await uploadLogoAction(form);
        if (uploaded.error) {
          setError(uploaded.error);
          return "failed";
        }
        if (uploaded.url) logoUrl = uploaded.url;
      }
      const next = { ...business, logoUrl };
      setBusiness(next);
      return (await persist("business", next)) ? "saved" : "failed";
    }
    if (step === "hours") return (await persist("hours", { ...hours, skipped: false })) ? "saved" : "failed";
    if (step === "contact") return (await persist("contact", contact)) ? "saved" : "failed";
    if (step === "services") return (await persist("services", services)) ? "saved" : "failed";
    return (await persist("brand", brand)) ? "saved" : "failed";
  }

  function advance() {
    setStep((current) => (current === "done" ? "done" : nextStep(current)));
  }

  function onContinue() {
    resetMessages();
    startTransition(async () => {
      if ((await saveCurrent()) !== "saved") return;
      advance();
    });
  }

  function onSkipHours() {
    resetMessages("skip");
    startTransition(async () => {
      const skipped = { timezone: hours.timezone, businessHours: null, skipped: true };
      const saved = await persist("hours", skipped);
      if (!saved) return;
      setHours((current) => ({ ...current, businessHours: null, skipped: true }));
      advance();
    });
  }

  function onBack() {
    resetMessages();
    setStep((current) => (current === "done" ? "brand" : (previousStep(current) ?? current)));
  }

  function onSaveLater() {
    resetMessages("save");
    startTransition(async () => {
      if (step === "hours") {
        const saved = await persist("hours", {
          timezone: hours.timezone,
          businessHours: hours.businessHours,
          skipped: hours.businessHours === null,
        });
        if (saved) setNotice(SAVED_NOTICE);
        return;
      }
      if ((await saveCurrent()) === "saved") setNotice(SAVED_NOTICE);
    });
  }

  function onSubmit() {
    resetMessages("submit");
    startTransition(async () => {
      const result = await submitOnboardingAction();
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.activated) {
        router.replace(business.template === "appointment" ? "/booking" : "/dashboard");
        return;
      }
      setSubmitted(true);
      setStep("done");
    });
  }

  function updateHours(day: (typeof DAYS)[number]["key"], patch: Partial<NonNullable<HoursStep["businessHours"]>[typeof day]>) {
    setHours((current) => {
      const currentHours = current.businessHours ?? defaultBusinessHours();
      return {
        ...current,
        skipped: false,
        businessHours: {
          ...currentHours,
          [day]: { ...currentHours[day], ...patch },
        },
      };
    });
  }

  const shownHours = hours.businessHours ?? defaultBusinessHours();

  return (
    <main className="mx-auto w-full max-w-2xl px-3 py-6 wrap-anywhere sm:px-6">
      <header className="mb-4">
        <p className="text-sm text-muted">Onboarding for {business.businessName || defaults.businessName}</p>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
          <h1 ref={heading} tabIndex={-1} aria-describedby="step-count" className="text-xl font-semibold tracking-tight text-ink">
            {STEP_LABEL[step]}
          </h1>
          <p id="step-count" className="shrink-0 text-xs text-muted">
            Step {stepNumber} of {TOTAL_STEPS}
          </p>
        </div>
        <ol className="mt-3 grid grid-cols-5 gap-1.5">
          {STEP_KEYS.map((key, index) => (
            <li
              key={key}
              aria-current={key === step ? "step" : undefined}
              className={`border-t-2 pt-1.5 text-xs ${index < stepNumber ? "border-ink" : "border-hairline"} ${key === step ? "font-semibold text-ink" : "text-muted"}`}
            >
              <span className="sr-only sm:not-sr-only">{STEP_LABEL[key]}</span>
            </li>
          ))}
        </ol>
      </header>

      {error ? (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger"
        >
          <span>{error}</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={{ continue: onContinue, skip: onSkipHours, save: onSaveLater, submit: onSubmit }[action]}
            disabled={pending}
          >
            Retry
          </Button>
        </div>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="mb-5 rounded-control border border-ok/30 bg-ok/10 px-3 py-2.5 text-sm text-ok"
        >
          {notice}
        </p>
      ) : null}

      <Card>
        <CardBody className="space-y-4">
          {step === "business" ? (
            <>
              <Input
                label="Business name"
                autoComplete="organization"
                value={business.businessName}
                onChange={(event) => setBusiness({ ...business, businessName: event.target.value })}
                error={fields.businessName}
                required
                size="lg"
              />
              <Input
                label="Business address"
                value={business.businessAddress}
                onChange={(event) => setBusiness({ ...business, businessAddress: event.target.value })}
                placeholder="Street, city, state, ZIP"
                error={fields.businessAddress}
                size="lg"
              />
              <Input
                label="Client URL"
                value={business.slug}
                onChange={(event) => setBusiness({ ...business, slug: event.target.value.toLowerCase() })}
                error={fields.slug}
                hint="Lowercase letters, numbers and hyphens."
                required
                size="lg"
              />
              <section className="space-y-2 border-t border-hairline pt-4">
                <header className="flex items-center gap-2 text-sm font-medium text-ink">
                  Workspace template
                  <InfoPopover
                    label="Workspace template"
                    title="Appointment-based business"
                    body="Starts your workspace with contacts, opportunities, manual follow-ups, online booking and a calendar. Automated messages stay off. Your later customizations are kept."
                  />
                </header>
                <Select
                  label="Workspace template"
                  isLabelHidden
                  value={business.template ?? "standard"}
                  options={[
                    { value: "standard", label: "Standard CRM" },
                    { value: "appointment", label: "Appointment-based business" },
                  ]}
                  onChange={(value) => setBusiness({
                    ...business,
                    template: value === "appointment" ? "appointment" : "standard",
                  })}
                  hint="The appointment template starts with contacts, follow-ups, booking and calendar. Configure availability and meeting methods in Booking and Appointments."
                />
              </section>
              <div className="space-y-2 border-t border-hairline pt-4">
                <label htmlFor="logo" className="text-sm font-medium text-ink">
                  Logo <span className="font-normal text-muted">(optional)</span>
                </label>
                {business.logoUrl ? (
                  <img
                    src={business.logoUrl}
                    alt="Business logo preview"
                    className="h-16 w-16 rounded-control border border-hairline object-contain"
                  />
                ) : null}
                <input
                  id="logo"
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(event) => setLogoFile(event.target.files?.[0] ?? null)}
                  className="block w-full text-sm text-muted file:mr-3 file:h-9 file:rounded-control file:border file:border-hairline file:bg-raised file:px-3 file:text-sm file:text-ink"
                />
                <p className="text-xs text-muted">PNG or JPG, up to 2 MB. You can add this later.</p>
              </div>
            </>
          ) : null}

          {step === "hours" ? (
            <>
              <p className="text-sm text-muted">{HOURS_LATER_NOTE}</p>
              <Select
                label="Timezone"
                value={hours.timezone}
                onChange={(value) => setHours({ ...hours, timezone: value })}
                error={fields.timezone}
                options={[
                  { value: TIMEZONE_NOT_SET, label: "Not set" },
                  ...timezoneOptions().map((zone) => ({ value: zone, label: zone })),
                ]}
              />
              <fieldset className="min-w-0 space-y-2">
                <legend className="text-sm font-medium text-ink">Business hours</legend>
                {DAYS.map(({ key: day, label }) => (
                  <div key={day} role="group" aria-label={label} className="grid grid-cols-2 items-center gap-2 border-t border-hairline pt-2 sm:flex sm:gap-3">
                    <span className="w-24 text-sm text-muted">{label}</span>
                    <Checkbox
                      key={`${day}-${shownHours[day].closed}`}
                      label="Closed"
                      name={`${day}-closed`}
                      defaultChecked={shownHours[day].closed}
                      onChange={(closed) => updateHours(day, { closed })}
                    />
                    <section className="col-span-2 flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
                      <input
                        type="time"
                        aria-label={`${day} opening time`}
                        value={shownHours[day].open}
                        disabled={shownHours[day].closed}
                        onChange={(event) => updateHours(day, { open: event.target.value })}
                        className="h-8 min-w-0 flex-1 rounded-control border border-hairline bg-raised px-1 text-sm text-ink disabled:opacity-50 sm:px-2"
                      />
                      <span className="text-sm text-muted">to</span>
                      <input
                        type="time"
                        aria-label={`${day} closing time`}
                        value={shownHours[day].close}
                        disabled={shownHours[day].closed}
                        onChange={(event) => updateHours(day, { close: event.target.value })}
                        className="h-8 min-w-0 flex-1 rounded-control border border-hairline bg-raised px-1 text-sm text-ink disabled:opacity-50 sm:px-2"
                      />
                    </section>
                  </div>
                ))}
                {hours.skipped ? (
                  <p className="text-xs text-muted">Not set yet. Add them now, or skip and set them later.</p>
                ) : null}
                {fields.businessHours ? <p className="text-xs text-danger">{fields.businessHours}</p> : null}
              </fieldset>
            </>
          ) : null}

          {step === "contact" ? (
            <>
              <PhoneInput
                label="Business phone"
                value={contact.businessPhone}
                onChange={phoneValue => setContact({ ...contact, businessPhone: phoneValue })}
                error={fields.businessPhone}
                required
                size="lg"
              />
              <Input
                label="Reply email"
                autoComplete="email"
                type="email"
                value={contact.replyEmail}
                onChange={(event) => setContact({ ...contact, replyEmail: event.target.value })}
                error={fields.replyEmail}
                required
                size="lg"
              />
              <Input
                label="Owner name"
                autoComplete="name"
                value={contact.ownerName}
                onChange={(event) => setContact({ ...contact, ownerName: event.target.value })}
                error={fields.ownerName}
                required
                size="lg"
              />
            </>
          ) : null}

          {step === "services" ? (
            <>
              <fieldset className="min-w-0 space-y-2">
                <legend className="text-sm font-medium text-ink">Services</legend>
                {services.services.map((service, index) => (
                  <div key={index} className="flex items-end gap-2">
                    <Input
                      label={`Service ${index + 1}`}
                      isLabelHidden
                      value={service}
                      onChange={(event) => {
                        const next = [...services.services];
                        next[index] = event.target.value;
                        setServices({ ...services, services: next });
                      }}
                      error={fields.services}
                      className="min-w-0 flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      iconOnly
                      aria-label={`Remove service ${index + 1}`}
                      icon={<X className="size-4" />}
                      onClick={() =>
                        setServices({
                          ...services,
                          services: services.services.filter((_, at) => at !== index),
                        })
                      }
                    />
                  </div>
                ))}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={<Plus className="size-4" />}
                  onClick={() => setServices({ ...services, services: [...services.services, ""] })}
                >
                  Add a service
                </Button>
              </fieldset>

              <div className="space-y-1 border-t border-hairline pt-5">
                <p className="text-sm text-muted">{COPY_NOTE}</p>
              </div>
              <Textarea
                label="Missed-call text-back message"
                value={services.missedCallCopy}
                onChange={(event) => setServices({ ...services, missedCallCopy: event.target.value })}
                error={fields.missedCallCopy}
                rows={4}
              />
              <Textarea
                label="Instant reply message"
                value={services.instantReplyCopy}
                onChange={(event) => setServices({ ...services, instantReplyCopy: event.target.value })}
                error={fields.instantReplyCopy}
                rows={4}
              />
            </>
          ) : null}

          {step === "brand" ? (
            <>
              <div className="flex items-end gap-3">
                <div>
                  <label htmlFor="brandColorPicker" className="text-sm font-medium text-ink">
                    Brand color
                  </label>
                  <input
                    id="brandColorPicker"
                    type="color"
                    value={brand.brandColor}
                    onChange={(event) => setBrand({ ...brand, brandColor: event.target.value })}
                    className="mt-2 block h-9 w-16 rounded-control border border-hairline bg-raised"
                  />
                </div>
                <Input
                  label="Color value"
                  value={brand.brandColor}
                  onChange={(event) => setBrand({ ...brand, brandColor: event.target.value })}
                  error={fields.brandColor}
                  className="min-w-0 flex-1"
                />
              </div>
              <Input
                label="Message name"
                value={brand.messageName}
                onChange={(event) => setBrand({ ...brand, messageName: event.target.value })}
                placeholder="The name customers see on your messages"
                error={fields.messageName}
                size="lg"
              />
            </>
          ) : null}

          {step === "done" ? (
            <div className="space-y-5">
              <FactList
                rows={[
                  ["Business", [business.businessName, business.businessAddress].filter(Boolean).join(", ")],
                  ["Opening hours", hours.businessHours && !hours.skipped ? "Set" : "Not set yet, you can add them later"],
                  ["Contact", [contact.ownerName, contact.replyEmail, contact.businessPhone].join(", ")],
                  ["Services", services.services.length > 0 ? services.services.join(", ") : "None added"],
                  ["Brand", [brand.messageName || business.businessName, brand.brandColor].filter(Boolean).join(", ")],
                ]}
              />
              <p className="text-sm text-muted">{INTEGRATIONS_LINE}</p>
              {submitted ? (
                <p
                  role="status"
                  className="rounded-control border border-ok/30 bg-ok/10 px-3 py-2.5 text-sm text-ok"
                >
                  {SUBMIT_NOTICE}
                </p>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  className="w-full"
                  isLoading={pending}
                  onClick={onSubmit}
                >
                  Submit onboarding
                </Button>
              )}
            </div>
          ) : null}
        </CardBody>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline p-4">
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {step !== "business" ? (
              <Button type="button" variant="secondary" onClick={onBack} disabled={pending}>
                Back
              </Button>
            ) : null}
            {step === "hours" ? (
              <Button type="button" variant="secondary" onClick={onSkipHours} disabled={pending} isLoading={pending && action === "skip"}>
                Set these later
              </Button>
            ) : null}
            {step !== "done" ? (
              <Button type="button" variant="primary" className="ml-auto" onClick={onContinue} disabled={pending} isLoading={pending && action === "continue"}>
                Continue
              </Button>
            ) : null}
          </div>
          {step !== "done" ? (
            <Button type="button" variant="ghost" onClick={onSaveLater} disabled={pending} isLoading={pending && action === "save"}>
              Save and continue later
            </Button>
          ) : null}
        </footer>
      </Card>
    </main>
  );
}
