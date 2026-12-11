"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { CheckboxList, CheckboxListItem } from "@astryxdesign/core/CheckboxList";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { sendClientOnboardingLink } from "@/app/(admin)/admin/clients/actions";
import { createClient } from "@/app/(admin)/admin/clients/new/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { CopyButton } from "@/components/shared/CopyButton";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import type { CreateClientState } from "@/lib/forms/states";
import { MODULES } from "@/lib/modules";
import { getField, timezoneOptions, TIMEZONE_NOT_SET } from "@/lib/onboarding-fields";
import type { TenantPlan } from "@/lib/db/types";
import { createClientSchema } from "@/lib/utils/validation";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

const PLANS: Array<{ value: TenantPlan; label: string }> = [
  { value: "crm_system", label: "CRM System" },
  { value: "full_automate", label: "Full Automate" },
];

const PHONE_MODES = [
  { value: "new", label: "Provision a new number" },
  { value: "existing", label: "Use the client's existing number" },
];

const ADD_ON_IDS = new Set<string>(
  MODULES.filter((module) => !module.alwaysOn && !module.defaultEnabled).map(
    (module) => module.id,
  ),
);

const CHANNELS = [
  { value: "email", label: "Email" },
  { value: "sms", label: "SMS" },
  { value: "whatsapp", label: "WhatsApp" },
];

const field = (name: string) => {
  const definition = getField(name);
  if (!definition) throw new Error(`No field definition for ${name}.`);
  return definition;
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

export function CreateClientForm({
  channels,
  defaultModuleIds,
}: {
  channels: { email: boolean; sms: boolean; whatsapp: boolean };
  defaultModuleIds: readonly string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState<CreateClientState | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const [businessName, setBusinessName] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [timezone, setTimezone] = useState("America/New_York");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [plan, setPlan] = useState<TenantPlan>("crm_system");
  const [modules, setModules] = useState<string[]>(() => [...defaultModuleIds]);
  const [phoneMode, setPhoneMode] = useState("new");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [adminNote, setAdminNote] = useState("");

  const [confirmNoAddOn, setConfirmNoAddOn] = useState(false);
  const [channel, setChannel] = useState("email");
  const [sendState, setSendState] = useState<{ error: string | null; notice: string | null } | null>(
    null,
  );
  const [sending, startSending] = useTransition();

  const values = {
    businessName,
    businessAddress,
    timezone,
    contactName,
    contactEmail,
    contactPhone,
    plan,
    modules,
    phoneMode,
    phoneNumber,
    adminNote,
  };

  const runCreate = () => {
    setFields({});
    startTransition(async () => {
      const result = await createClient(values);
      setState(result);
      if (result.status === "error") {
        setFields(result.fields);
        toast.show(toastFailed("create the client", result.error));
        return;
      }
      toast.show(
        TOAST_COPY.clientCreated(result.tenantName, () =>
          router.push(`/admin/clients/${result.tenantId}`),
        ),
      );
    });
  };

  const submit = () => {
    const parsed = createClientSchema.safeParse(values);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        next[String(issue.path[0] ?? "form")] ??= issue.message;
      }
      setFields(next);
      setState({
        status: "error",
        error: parsed.error.issues[0]?.message ?? "",
        errorCode: "CRM_VALIDATION_FAILED",
        errorDetail: {},
        fields: next,
      });
      return;
    }

    if (!modules.some((id) => ADD_ON_IDS.has(id))) {
      setConfirmNoAddOn(true);
      return;
    }

    runCreate();
  };

  if (state?.status === "created") {
    const unavailable = !channels.sms || !channels.whatsapp;
    return (
      <div className="mx-auto w-full max-w-[40rem]">
        <Card>
          <CardHeader title="Client created" description={state.tenantName} />
          <CardBody className="space-y-5">
            <div className="space-y-3">
              <div className="rounded-control border border-hairline bg-raised p-3">
                <p className="text-xs text-muted">Onboarding link</p>
                <p className="mt-1 break-all text-sm text-ink">{state.onboardingLink}</p>
                <div className="mt-2">
                  <CopyButton value={state.onboardingLink} />
                </div>
              </div>

              <div className="rounded-control border border-hairline bg-raised p-3">
                <p className="text-xs text-muted">Access code</p>
                <p className="mt-1 font-mono text-lg tracking-widest text-ink">{state.accessCode}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <CopyButton value={state.accessCode} label="Copy code" />
                  <span className="text-xs text-muted">Expires in 7 days</span>
                </div>
              </div>

              <div className="rounded-control border border-hairline bg-raised p-3">
                <p className="text-xs text-muted">Review link</p>
                <p className="mt-1 break-all text-sm text-ink">{state.reviewLink}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <CopyButton value={state.reviewLink} />
                  <Button
                    size="sm"
                    variant="secondary"
                    href={state.reviewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open
                  </Button>
                </div>
                <p className="mt-2 text-xs text-muted">For you only. The client does not see this.</p>
              </div>
            </div>

            <div className="space-y-3 border-t border-hairline pt-4">
              <Select
                label="Send the link by"
                options={CHANNELS.map((entry) => ({
                  value: entry.value,
                  label: entry.label,
                  disabled: !channels[entry.value as keyof typeof channels],
                }))}
                value={channel}
                onChange={setChannel}
              />
              {unavailable ? (
                <p className="text-xs text-muted">
                  Set up the phone provider to enable SMS and WhatsApp.
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  disabled={sending}
                  onClick={() => {
                    setSendState(null);
                    startSending(async () => {
                      const result = await sendClientOnboardingLink(
                        state.tenantId,
                        channel as "email" | "sms" | "whatsapp",
                      );
                      setSendState(result);
                    });
                  }}
                >
                  {sending ? "Sending..." : "Send onboarding link"}
                </Button>
                <Button variant="secondary" href={`/admin/clients/${state.tenantId}`}>
                  View client
                </Button>
              </div>

              {sendState?.error ? (
                <p role="alert" className="text-xs text-danger">
                  {sendState.error}
                </p>
              ) : null}
              {sendState?.notice ? <p className="text-xs text-ok">{sendState.notice}</p> : null}
            </div>
          </CardBody>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[40rem]">
      <ConfirmDialog
        open={confirmNoAddOn}
        title="No add-on modules selected."
        description="The client gets the defaults only. Continue?"
        confirmLabel="Continue"
        destructive={false}
        onClose={() => setConfirmNoAddOn(false)}
        onConfirm={runCreate}
      />
      <Card>
        <CardBody className="space-y-8">
          <Section title="Business">
            <Input
              label={field("businessName").label}
              placeholder={field("businessName").placeholder ?? undefined}
              value={businessName}
              onChange={(event) => setBusinessName(event.target.value)}
              error={fields.businessName}
              maxLength={120}
              required
            />
            <Input
              label={field("businessAddress").label}
              placeholder={field("businessAddress").placeholder ?? undefined}
              value={businessAddress}
              onChange={(event) => setBusinessAddress(event.target.value)}
              error={fields.businessAddress}
              maxLength={200}
            />
            <Select
              label={field("timezone").label}
              options={[
                { value: TIMEZONE_NOT_SET, label: "Not set" },
                ...timezoneOptions().map((zone) => ({ value: zone, label: zone })),
              ]}
              value={timezone}
              onChange={setTimezone}
              error={fields.timezone}
            />
          </Section>

          <Section title="Contact">
            <Input
              label={field("contactName").label}
              placeholder={field("contactName").placeholder ?? undefined}
              value={contactName}
              onChange={(event) => setContactName(event.target.value)}
              error={fields.contactName}
              maxLength={120}
              required
            />
            <Input
              label={field("contactEmail").label}
              type="email"
              placeholder={field("contactEmail").placeholder ?? undefined}
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
              error={fields.contactEmail}
              required
            />
            <PhoneInput
              label={field("contactPhone").label}
              placeholder={field("contactPhone").placeholder ?? undefined}
              value={contactPhone}
              onChange={phoneValue => setContactPhone(phoneValue)}
              error={fields.contactPhone}
              required
            />
          </Section>

          <Section title="Plan and modules">
            <Select
              label="Plan"
              options={PLANS.map((entry) => ({ value: entry.value, label: entry.label }))}
              value={plan}
              onChange={(next) => setPlan(next === "full_automate" ? "full_automate" : "crm_system")}
              error={fields.plan}
            />
            <CheckboxList
              label="Modules"
              description="Defaults are checked. Add-ons can be switched on now or later."
              value={modules}
              onChange={setModules}
              status={fields.modules ? { type: "error", message: fields.modules } : undefined}
              hasDividers
            >
              {MODULES.map((module) => (
                <CheckboxListItem
                  key={module.id}
                  value={module.id}
                  label={
                    <span className="flex flex-wrap items-center gap-2">
                      {module.name}
                      {module.alwaysOn ? <Badge tone="neutral">Always on</Badge> : null}
                    </span>
                  }
                  description={module.description}
                  isDisabled={module.alwaysOn}
                />
              ))}
            </CheckboxList>
          </Section>

          <Section title="Phone number">
            <RadioList
              label="Phone number"
              isLabelHidden
              value={phoneMode}
              onChange={setPhoneMode}
              description="The number this client sends from."
            >
              {PHONE_MODES.map((mode) => (
                <RadioListItem key={mode.value} value={mode.value} label={mode.label} />
              ))}
            </RadioList>
            {phoneMode === "existing" ? (
              <PhoneInput
                label="Current business number"
                value={phoneNumber}
                onChange={phoneValue => setPhoneNumber(phoneValue)}
                error={fields.phoneNumber}
                placeholder="(555) 123-4567"
                required
              />
            ) : null}
          </Section>

          <Section title="Calendar and billing">
            <div className="flex items-center justify-between gap-4 rounded-control border border-hairline px-3 py-2">
              <span className="text-sm text-ink">Calendar</span>
              <span className="text-xs text-muted">Connect later</span>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-control border border-hairline px-3 py-2">
              <span className="text-sm text-ink">Stripe</span>
              <span className="text-xs text-muted">Connect later</span>
            </div>
          </Section>

          <Section title="Note">
            <Textarea
              label="Admin note"
              placeholder="Anything to remember about this client. Only you see this."
              value={adminNote}
              onChange={(event) => setAdminNote(event.target.value)}
              error={fields.adminNote}
              maxLength={2000}
            />
          </Section>

          {state?.status === "error" ? (
            <div
              role="alert"
              className="rounded-control border border-danger/40 bg-danger/10 px-3 py-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm text-danger">{state.error}</p>
                <span className="rounded bg-danger/10 px-1.5 py-0.5 font-mono text-[0.6875rem] text-danger">
                  {state.errorCode}
                </span>
              </div>
              <div className="mt-3">
                <Button variant="secondary" size="sm" onClick={submit} disabled={pending}>
                  Retry
                </Button>
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 border-t border-hairline pt-4">
            <Button variant="secondary" href="/admin/clients" disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit} disabled={pending}>
              {pending ? "Creating client..." : "Create client"}
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
