"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, CalendarDays, Check, Plus, X } from "lucide-react";
import {
  saveStepAction,
  submitOnboardingAction,
  uploadLogoAction,
  type StepSaveState,
} from "@/app/onboarding/actions";
import { AuthShell } from "@/components/auth/AuthShell";
import { OnboardingExit } from "@/components/onboarding/OnboardingExit";
import { Button } from "@/components/ui/Button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/Input";
import { FactList } from "@/components/shared/FactList";
import { InfoPopover } from "@/components/shared/InfoPopover";
import {
  COPY_NOTE,
  DEFAULT_MESSAGE_COPY,
  HOURS_LATER_NOTE,
  INTEGRATIONS_LINE,
  STEP_INTRO,
  STEP_LABEL,
  STEP_QUESTION,
  SUBMIT_NOTICE,
  TOTAL_STEPS,
  defaultBusinessHours,
  firstIncompleteStep,
  nextStep,
  previousStep,
  stepNumberFor,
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
import { cn } from "@/lib/utils/cn";

const SAVED_NOTICE = "Saved. You can close this page and come back any time.";

const TEMPLATE_OPTIONS = [
  {
    value: "standard" as const,
    label: "Standard CRM",
    description: "For leads, deals and projects you move by hand.",
    icon: Briefcase,
  },
  {
    value: "appointment" as const,
    label: "Appointment-based business",
    description: "Starts with contacts, follow-ups, online booking and a calendar.",
    icon: CalendarDays,
  },
];

type StepAction = "continue" | "skip" | "skipLogo" | "save" | "submit";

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
  const logoInput = useRef<HTMLInputElement>(null);
  const previous = useRef(step);
  const [action, setAction] = useState<StepAction>("continue");

  useEffect(() => {
    if (previous.current !== step) heading.current?.focus();
    previous.current = step;
  }, [step]);

  const stepNumber = stepNumberFor(step);
  const question = step === "done" && submitted ? "You're all set." : STEP_QUESTION[step];
  const intro =
    step === "done" && submitted ? "Here is what you sent us." : STEP_INTRO[step];

  function resetMessages(next: StepAction = "continue") {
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
      if (logoFile) {
        setLogoFile(null);
        if (logoInput.current) logoInput.current.value = "";
      }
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

  function onSkipLogo() {
    resetMessages("skipLogo");
    startTransition(async () => {
      setLogoFile(null);
      if (logoInput.current) logoInput.current.value = "";
      const next = { ...business, logoUrl: business.logoUrl ?? "" };
      if (!(await persist("business", next))) return;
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

  function updateHours(
    day: (typeof DAYS)[number]["key"],
    patch: Partial<NonNullable<HoursStep["businessHours"]>[typeof day]>,
  ) {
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
  const brandPreview = /^#[0-9a-fA-F]{6}$/.test(brand.brandColor)
    ? brand.brandColor
    : defaultBrandColor;
  const senderName = brand.messageName.trim() || business.businessName.trim() || "Your business";
  const retryAction: Record<StepAction, () => void> = {
    continue: onContinue,
    skip: onSkipHours,
    skipLogo: onSkipLogo,
    save: onSaveLater,
    submit: onSubmit,
  };

  return (
    <AuthShell size="xl" headerAction={<OnboardingExit />}>
      <div className="space-y-5">
        <header className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted">
            <span className="font-medium text-ink">{STEP_LABEL[step]}</span>
            <span id="step-count" className="shrink-0 tabular-nums">
              Step {stepNumber} of {TOTAL_STEPS}
            </span>
          </div>
          <progress
            value={stepNumber}
            max={TOTAL_STEPS}
            aria-label="Onboarding progress"
            className="h-2 w-full accent-accent"
          />
          <div className="space-y-1.5">
            <h1
              ref={heading}
              tabIndex={-1}
              aria-describedby="step-count"
              className="text-xl font-semibold tracking-tight wrap-anywhere text-ink sm:text-2xl"
            >
              {question}
            </h1>
            <p className="max-w-prose text-sm leading-relaxed text-muted">{intro}</p>
          </div>
        </header>

        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger"
          >
            <span className="min-w-0">{error}</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={retryAction[action]}
              disabled={pending}
            >
              Retry
            </Button>
          </div>
        ) : null}
        {notice ? (
          <p
            role="status"
            className="rounded-control border border-ok/30 bg-ok/10 px-3 py-2.5 text-sm text-ok"
          >
            {notice}
          </p>
        ) : null}

        <div className="space-y-5">
          {step === "business" ? (
            <>
              <div className="space-y-4">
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
                  label="Client URL"
                  value={business.slug}
                  onChange={(event) => setBusiness({ ...business, slug: event.target.value.toLowerCase() })}
                  error={fields.slug}
                  hint="Lowercase letters, numbers and hyphens. This is the end of your booking link."
                  required
                  size="lg"
                />
              </div>

              <fieldset className="min-w-0 space-y-3 border-t border-hairline pt-5">
                <legend className="sr-only">What kind of business is this?</legend>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-ink">What kind of business is this?</h2>
                    <p className="text-xs leading-relaxed text-muted">
                      Pick the setup that fits best. You can change it later.
                    </p>
                  </div>
                  <InfoPopover
                    label="Workspace template"
                    title="Appointment-based business"
                    body="Starts your workspace with contacts, opportunities, manual follow-ups, online booking and a calendar. Automated messages stay off. Your later customizations are kept."
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {TEMPLATE_OPTIONS.map((option) => {
                    const selected = (business.template ?? "standard") === option.value;
                    const Icon = option.icon;
                    return (
                      <label
                        key={option.value}
                        data-template-option={option.value}
                        data-selected={selected ? "true" : "false"}
                        className={cn(
                          "relative flex min-h-11 cursor-pointer flex-col gap-2 rounded-card border p-4 transition-colors duration-150 motion-reduce:transition-none focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent",
                          selected
                            ? "border-accent bg-accent/10"
                            : "border-hairline bg-raised hover:border-ink/25",
                        )}
                      >
                        <input
                          type="radio"
                          name="workspace-template"
                          value={option.value}
                          checked={selected}
                          onChange={() => setBusiness({ ...business, template: option.value })}
                          aria-labelledby={`template-${option.value}-label`}
                          aria-describedby={`template-${option.value}-description`}
                          className="sr-only"
                        />
                        <span className="flex items-start justify-between gap-3">
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              aria-hidden
                              className={cn(
                                "flex size-8 shrink-0 items-center justify-center rounded-control border transition-colors duration-150 motion-reduce:transition-none",
                                selected
                                  ? "border-accent/40 bg-accent/15 text-accent"
                                  : "border-hairline bg-surface text-muted",
                              )}
                            >
                              <Icon className="size-4" />
                            </span>
                            <span id={`template-${option.value}-label`} className="text-sm font-semibold wrap-anywhere text-ink">
                              {option.label}
                            </span>
                          </span>
                          <span
                            aria-hidden
                            className={cn(
                              "flex size-5 shrink-0 items-center justify-center rounded-control border transition-all duration-150 motion-reduce:transition-none",
                              selected
                                ? "scale-100 border-accent bg-accent text-bg"
                                : "scale-90 border-hairline text-transparent",
                            )}
                          >
                            <Check className="size-3" />
                          </span>
                        </span>
                        <span id={`template-${option.value}-description`} className="text-xs leading-relaxed text-muted">
                          {option.description}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <section className="space-y-4 border-t border-hairline pt-5">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-ink">A few helpful details</h2>
                  <p className="text-xs leading-relaxed text-muted">
                    You can add or change these later in Settings.
                  </p>
                </div>
                <Input
                  label="Business address"
                  value={business.businessAddress}
                  onChange={(event) => setBusiness({ ...business, businessAddress: event.target.value })}
                  placeholder="Street, city, state, ZIP"
                  hint="Optional. Helps customers find you."
                  error={fields.businessAddress}
                  size="lg"
                />
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-ink">
                      <label htmlFor="logo">Business logo</label>
                    </h2>
                    <span className="rounded-control border border-hairline bg-raised px-2 py-0.5 text-xs font-medium text-muted">
                      Optional
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted">
                    No logo? No problem. We&apos;ll use a simple store icon for now. You can add one later in
                    Settings.
                  </p>
                  {business.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={business.logoUrl}
                      alt="Business logo preview"
                      className="size-16 rounded-control border border-hairline bg-raised object-contain"
                    />
                  ) : null}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      ref={logoInput}
                      id="logo"
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(event) => setLogoFile(event.target.files?.[0] ?? null)}
                      className="block min-h-11 w-full min-w-0 flex-1 cursor-pointer rounded-control border border-hairline bg-raised text-sm text-muted file:mr-3 file:min-h-11 file:cursor-pointer file:border-0 file:border-r file:border-hairline file:bg-surface file:px-3 file:text-sm file:font-medium file:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      className="min-h-11 w-full sm:w-auto"
                      onClick={onSkipLogo}
                      disabled={pending}
                      isLoading={pending && action === "skipLogo"}
                    >
                      Skip for now
                    </Button>
                  </div>
                  {logoFile ? (
                    <p className="text-xs leading-relaxed text-muted">
                      Selected: {logoFile.name}. It uploads when you press Continue.
                    </p>
                  ) : null}
                  <p className="text-xs leading-relaxed text-muted">PNG or JPG, up to 2 MB.</p>
                </div>
              </section>
            </>
          ) : null}

          {step === "hours" ? (
            <>
              <p className="text-sm leading-relaxed text-muted">{HOURS_LATER_NOTE}</p>
              <Select
                label="Timezone"
                value={hours.timezone}
                onChange={(value) => setHours({ ...hours, timezone: value })}
                error={fields.timezone}
                hint="We use this for appointment times and due dates."
                options={[
                  { value: TIMEZONE_NOT_SET, label: "Not set" },
                  ...timezoneOptions().map((zone) => ({ value: zone, label: zone })),
                ]}
              />
              <fieldset className="min-w-0 space-y-2.5">
                <legend className="text-sm font-medium text-ink">Business hours</legend>
                {DAYS.map(({ key: day, label }) => (
                  <div
                    key={day}
                    role="group"
                    aria-label={label}
                    className="grid gap-2 rounded-control border border-hairline bg-raised/40 p-2.5 sm:grid-cols-[6rem_auto_1fr] sm:items-center sm:gap-3"
                  >
                    <span className="text-sm font-medium text-ink">{label}</span>
                    <Checkbox
                      key={`${day}-${shownHours[day].closed}`}
                      label="Closed"
                      name={`${day}-closed`}
                      defaultChecked={shownHours[day].closed}
                      onChange={(closed) => updateHours(day, { closed })}
                    />
                    <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                      <input
                        type="time"
                        aria-label={`${day} opening time`}
                        value={shownHours[day].open}
                        disabled={shownHours[day].closed}
                        onChange={(event) => updateHours(day, { open: event.target.value })}
                        className="h-11 min-w-0 flex-1 rounded-control border border-hairline bg-raised px-2 text-sm text-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      />
                      <span className="text-sm text-muted">to</span>
                      <input
                        type="time"
                        aria-label={`${day} closing time`}
                        value={shownHours[day].close}
                        disabled={shownHours[day].closed}
                        onChange={(event) => updateHours(day, { close: event.target.value })}
                        className="h-11 min-w-0 flex-1 rounded-control border border-hairline bg-raised px-2 text-sm text-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      />
                    </div>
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
            <div className="space-y-4">
              <PhoneInput
                label="Business phone"
                value={contact.businessPhone}
                onChange={(phoneValue) => setContact({ ...contact, businessPhone: phoneValue })}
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
                hint="Customer replies go to this address."
                error={fields.replyEmail}
                required
                size="lg"
              />
              <Input
                label="Owner name"
                autoComplete="name"
                value={contact.ownerName}
                onChange={(event) => setContact({ ...contact, ownerName: event.target.value })}
                hint="We use this to greet you in messages."
                error={fields.ownerName}
                required
                size="lg"
              />
            </div>
          ) : null}

          {step === "services" ? (
            <div className="space-y-5">
              <fieldset className="min-w-0 space-y-2.5">
                <legend className="text-sm font-medium text-ink">Services</legend>
                {services.services.length === 0 ? (
                  <p className="text-xs leading-relaxed text-muted">
                    No services yet. Add the first one here, or leave the list empty for now.
                  </p>
                ) : null}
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
                  className="min-h-11 sm:min-h-0"
                  icon={<Plus className="size-4" />}
                  onClick={() => setServices({ ...services, services: [...services.services, ""] })}
                >
                  Add a service
                </Button>
              </fieldset>

              <section className="space-y-4 border-t border-hairline pt-5">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-ink">Default replies</h2>
                  <p className="text-sm leading-relaxed text-muted">{COPY_NOTE}</p>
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
              </section>
            </div>
          ) : null}

          {step === "brand" ? (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <div className="shrink-0">
                  <label htmlFor="brandColorPicker" className="text-sm font-medium text-ink">
                    Brand color
                  </label>
                  <input
                    id="brandColorPicker"
                    type="color"
                    value={brand.brandColor}
                    onChange={(event) => setBrand({ ...brand, brandColor: event.target.value })}
                    className="mt-2 block h-11 w-16 cursor-pointer rounded-control border border-hairline bg-raised p-1"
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
              <div className="flex items-center gap-3 rounded-control border border-hairline bg-raised px-3 py-2.5">
                <span
                  aria-hidden
                  className="size-8 shrink-0 rounded-control border border-hairline"
                  style={{ backgroundColor: brandPreview }}
                />
                <p className="min-w-0 text-sm leading-relaxed text-muted">
                  A quick look at your color.{" "}
                  <span className="font-medium wrap-anywhere text-ink">{senderName}</span> uses it on
                  messages.
                </p>
              </div>
              <Input
                label="Message name"
                value={brand.messageName}
                onChange={(event) => setBrand({ ...brand, messageName: event.target.value })}
                hint="The name customers see on your messages."
                error={fields.messageName}
                size="lg"
              />
            </div>
          ) : null}

          {step === "done" ? (
            <div className="space-y-5">
              <FactList
                rows={[
                  ["Business", [business.businessName, business.businessAddress].filter(Boolean).join(", ")],
                  ["Logo", business.logoUrl ? "Added" : "Skipped for now"],
                  ["Opening hours", hours.businessHours && !hours.skipped ? "Set" : "Not set yet, you can add them later"],
                  ["Contact", [contact.ownerName, contact.replyEmail, contact.businessPhone].join(", ")],
                  ["Services", services.services.length > 0 ? services.services.join(", ") : "None added"],
                  ["Brand", [brand.messageName || business.businessName, brand.brandColor].filter(Boolean).join(", ")],
                ]}
              />
              <p className="text-sm leading-relaxed text-muted">{INTEGRATIONS_LINE}</p>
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
        </div>

        {step !== "done" ? (
          <footer className="flex flex-col gap-3 border-t border-hairline pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {step !== "business" ? (
                <Button type="button" variant="secondary" onClick={onBack} disabled={pending}>
                  Back
                </Button>
              ) : null}
              {step === "hours" ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={onSkipHours}
                  disabled={pending}
                  isLoading={pending && action === "skip"}
                >
                  Set these later
                </Button>
              ) : null}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button
                type="button"
                variant="ghost"
                className="w-full sm:w-auto"
                onClick={onSaveLater}
                disabled={pending}
                isLoading={pending && action === "save"}
              >
                Save and continue later
              </Button>
              <Button
                type="button"
                variant="primary"
                className="w-full sm:w-auto"
                onClick={onContinue}
                disabled={pending}
                isLoading={pending && action === "continue"}
              >
                Continue
              </Button>
            </div>
          </footer>
        ) : (
          <footer className="flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
            <Button type="button" variant="secondary" onClick={onBack} disabled={pending}>
              Back
            </Button>
          </footer>
        )}
      </div>
    </AuthShell>
  );
}
