"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  changeClientEmail,
  disableClientTwoFactor,
  forceSignOutEverywhere,
  listClientSessions,
  resetClientPassword,
  resendClientInvite,
  revokeClientSession,
} from "@/app/(admin)/admin/clients/actions";
import { ActionPanel } from "@/components/admin/clients/admin-actions/ActionPanel";
import { OpenTenantAccountButton } from "@/components/admin/clients/OpenTenantAccountButton";
import { AutomationsGroup } from "@/components/admin/clients/admin-actions/AutomationsGroup";
import { BillingGroup } from "@/components/admin/clients/admin-actions/BillingGroup";
import { DataGroup } from "@/components/admin/clients/admin-actions/DataGroup";
import {
  SupportGroup,
  type OnboardingDefaults,
} from "@/components/admin/clients/admin-actions/SupportGroup";
import { IntegrationsGroup } from "@/components/admin/clients/admin-actions/IntegrationsGroup";
import { UsersGroup } from "@/components/admin/clients/admin-actions/UsersGroup";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import type { TenantUser } from "@/lib/clients/team";
import type { TenantPlan } from "@/lib/db/types";
import type { TenantIntegration } from "@/lib/integrations";
import type { Invoice } from "@/lib/invoices";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { formatDateTime } from "@/lib/utils/format";
import { describeUserAgent } from "@/lib/utils/user-agent";
import { Icon } from "@astryxdesign/core/Icon";
import {
  AtSign,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  MonitorSmartphone,
  Plug,
  ReceiptText,
  ShieldOff,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

type SessionRow = {
  id: string;
  user_agent: string | null;
  ip: string | null;
  created_at: string;
  updated_at: string;
};

type DialogKind =
  | "password"
  | "signout"
  | "invite"
  | "twoFactor"
  | "email"
  | "sessions";

const ACTIONS: Array<{ label: string; kind: DialogKind; icon: LucideIcon }> = [
  { label: "Reset password", kind: "password", icon: KeyRound },
  { label: "Sign out everywhere", kind: "signout", icon: LogOut },
  { label: "Resend invite", kind: "invite", icon: Mail },
  { label: "Turn off 2FA", kind: "twoFactor", icon: ShieldOff },
  { label: "Change email", kind: "email", icon: AtSign },
  { label: "View sessions", kind: "sessions", icon: MonitorSmartphone },
];

export function AdminActionsCard({
  tenantId,
  businessName,
  workflowsPaused,
  users,
  integrations,
  invoices,
  stripeConnected,
  hasBillingCustomer,
  plan,
  enabledModuleIds,
  onboarding,
  channels,
}: {
  tenantId: string;
  businessName: string;
  workflowsPaused: boolean;
  users: TenantUser[];
  integrations: TenantIntegration[];
  invoices: Invoice[];
  stripeConnected: boolean;
  hasBillingCustomer: boolean;
  plan: TenantPlan;
  enabledModuleIds: string[];
  onboarding: OnboardingDefaults;
  channels: Record<"email" | "sms" | "whatsapp", boolean>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [userId, setUserId] = useState(users[0]?.id ?? "");
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);

  const selected = users.find((user) => user.id === userId) ?? null;
  const email = selected?.email ?? "";
  const noUsers = users.length === 0;
  const connectedCount = integrations.filter((row) => row.connected).length;
  const openInvoices = invoices.filter((invoice) => invoice.status !== "paid").length;

  function close() {
    setDialog(null);
    setError(null);
    setConfirmRevoke(null);
  }

  function begin(kind: DialogKind) {
    setError(null);
    setNewEmail("");
    if (kind === "sessions") {
      setSessions([]);
      setDialog("sessions");
      void loadSessions();
      return;
    }
    setDialog(kind);
  }

  async function loadSessions() {
    setSessionsLoading(true);
    const result = await listClientSessions(tenantId, userId);
    setSessionsLoading(false);
    if (result.error) {
      setError(result.error);
      toast.show(toastFailed("read the sessions", result.error));
      return;
    }
    setSessions(result.sessions);
  }

  async function run(
    work: () => Promise<{ error: string | null }>,
    success: () => void,
    failureAction: string,
  ) {
    const result = await work();
    if (result.error) {
      setError(result.error);
      toast.show(toastFailed(failureAction, result.error));
      return;
    }
    success();
    close();
    router.refresh();
  }

  return (
    <Card>
      <CardHeader
        title="Admin actions"
        info={
          <InfoPopover
            title="Admin actions"
            label="admin actions"
            body="The actions you can take for this client, when they need help. Every action is recorded in the audit log."
          />
        }
      />
      <CardBody className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <SummaryTile icon={UsersRound} label="Client users" value={String(users.length)} />
          <SummaryTile
            icon={Plug}
            label="Integrations connected"
            value={`${connectedCount} of ${integrations.length}`}
          />
          <SummaryTile
            icon={ReceiptText}
            label="Open invoices"
            value={String(openInvoices)}
          />
        </div>

        <div className="space-y-3">
          <GroupLabel>Client access</GroupLabel>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.35fr)]">
            <ActionPanel
              icon={KeyRound}
              title="Access"
              description="Help a client user sign in and manage their sessions."
              meta={<Badge tone="neutral">{selected ? "1 selected" : "No user"}</Badge>}
            >
              <Select
                label="User"
                hint={
                  noUsers
                    ? "This client has no user accounts yet. Create one before using these actions."
                    : undefined
                }
                options={users.map((user) => ({
                  value: user.id,
                  label: `${user.email}${user.role === "client_admin" ? " (Owner)" : ""}`,
                }))}
                value={userId}
                onChange={setUserId}
                disabled={noUsers}
              />

              {error ? (
                <p role="alert" className="text-xs text-danger">
                  {error}
                </p>
              ) : null}

              <div className="grid gap-2">
                {ACTIONS.map((action) => (
                  <Button
                    key={action.kind}
                    variant="secondary"
                    icon={<Icon icon={action.icon} size="xsm" />}
                    className="justify-start"
                    disabled={!selected}
                    onClick={() => begin(action.kind)}
                  >
                    {action.label}
                  </Button>
                ))}
                <OpenTenantAccountButton
                  tenantId={tenantId}
                  disabled={!selected}
                  trigger={({ onClick, disabled }) => (
                    <Button
                      variant="secondary"
                      icon={<Icon icon={ExternalLink} size="xsm" />}
                      className="justify-start"
                      onClick={onClick}
                      disabled={disabled}
                    >
                      Open tenant account
                    </Button>
                  )}
                />
              </div>
            </ActionPanel>

            <UsersGroup tenantId={tenantId} businessName={businessName} users={users} />
          </div>
        </div>

        <div className="space-y-3">
          <GroupLabel>Operations</GroupLabel>
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            <AutomationsGroup
              tenantId={tenantId}
              businessName={businessName}
              paused={workflowsPaused}
            />
            <DataGroup tenantId={tenantId} businessName={businessName} />
            <IntegrationsGroup
              tenantId={tenantId}
              businessName={businessName}
              integrations={integrations}
            />
          </div>
        </div>

        <div className="space-y-3">
          <GroupLabel>Account</GroupLabel>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)]">
            <BillingGroup
              tenantId={tenantId}
              businessName={businessName}
              plan={plan}
              invoices={invoices}
              stripeConnected={stripeConnected}
              hasBillingCustomer={hasBillingCustomer}
              enabledModuleIds={enabledModuleIds}
            />
            <SupportGroup
              tenantId={tenantId}
              businessName={businessName}
              defaults={onboarding}
              channels={channels}
            />
          </div>
        </div>
      </CardBody>

      <ConfirmDialog
        open={dialog === "password"}
        title="Send a reset link?"
        description={`Send a password reset link to ${email}? They will set their own new password. The link expires in 1 hour.`}
        confirmLabel="Send reset link"
        destructive={false}
        onClose={close}
        onConfirm={() =>
          run(() => resetClientPassword(tenantId, userId), () => toast.show(TOAST_COPY.resetLinkSent(email)), "send the reset link")
        }
      />

      <ConfirmDialog
        open={dialog === "signout"}
        title="Sign out everywhere?"
        description={`Sign ${email} out everywhere? They will be signed out on every device within an hour, and will need to sign in again.`}
        confirmLabel="Sign out everywhere"
        destructive={false}
        onClose={close}
        onConfirm={() =>
          run(() => forceSignOutEverywhere(tenantId, userId), () => toast.show(TOAST_COPY.signedOutEverywhere(email)), "sign the user out")
        }
      />

      <ConfirmDialog
        open={dialog === "invite"}
        title="Resend the invite?"
        description={`Resend the login invite to ${email}? The old invite will no longer work.`}
        confirmLabel="Resend invite"
        destructive={false}
        onClose={close}
        onConfirm={() =>
          run(() => resendClientInvite(tenantId, userId), () => toast.show(TOAST_COPY.inviteResent(email)), "resend the invite")
        }
      />

      <ConfirmDialog
        open={dialog === "twoFactor"}
        title="Turn off two-factor authentication?"
        description={`Turn off two-factor authentication for ${email}? They will sign in with just their password, and should turn 2FA back on after they sign in.`}
        confirmLabel="Turn off 2FA"
        destructive
        onClose={close}
        onConfirm={() =>
          run(() => disableClientTwoFactor(tenantId, userId), () => toast.show(TOAST_COPY.twoFactorOff(email)), "turn off two-factor authentication")
        }
      />

      <ConfirmDialog
        open={dialog === "email"}
        title="Change the email"
        description="The new email must be verified. A verification link will be sent to it."
        confirmLabel="Change email"
        destructive={false}
        onClose={close}
        onConfirm={() =>
          run(
            () => changeClientEmail(tenantId, userId, newEmail),
            () => toast.show(TOAST_COPY.emailChanged(newEmail.trim().toLowerCase())),
            "change the email",
          )
        }
      >
        <Input
          label="New email"
          name="newEmail"
          value={newEmail}
          onChange={(event) => setNewEmail(event.target.value)}
        />
      </ConfirmDialog>

      <Modal
        open={dialog === "sessions"}
        onClose={close}
        title="Active sessions"
        description={`${email}. Each session shows the browser, the operating system, the IP address, and the last active time.`}
        width="32.5rem"
        footer={
          <Button variant="ghost" onClick={close}>
            Close
          </Button>
        }
      >
        {sessionsLoading ? <p className="text-sm text-muted">Loading sessions.</p> : null}

        {!sessionsLoading && sessions.length === 0 ? (
          <EmptyState compact icon={MonitorSmartphone} title="No active sessions." />
        ) : null}

        {sessions.length > 0 ? (
          <ul className="space-y-2">
            {sessions.map((session) => (
              <li
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-hairline px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm text-ink">{describeUserAgent(session.user_agent)}</p>
                  <p className="text-xs text-muted">
                    {session.ip ?? "No IP recorded"} · Last active {formatDateTime(session.updated_at)}
                  </p>
                </div>
                {confirmRevoke === session.id ? (
                  <span className="flex items-center gap-2">
                    <Button
                      variant="danger"
                      onClick={() => {
                        void run(
                          () => revokeClientSession(tenantId, userId, session.id),
                          () => toast.show(TOAST_COPY.sessionRevoked()),
                          "revoke the session",
                        );
                        setConfirmRevoke(null);
                        void loadSessions();
                      }}
                    >
                      Confirm revoke
                    </Button>
                    <Button variant="ghost" onClick={() => setConfirmRevoke(null)}>
                      Cancel
                    </Button>
                  </span>
                ) : (
                  <Button variant="secondary" onClick={() => setConfirmRevoke(session.id)}>
                    Revoke
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : null}

      </Modal>
    </Card>
  );
}

function SummaryTile({
  icon: Glyph,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-control border border-hairline bg-bg px-4 py-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-control border border-hairline bg-raised text-accent">
        <Glyph className="size-4" strokeWidth={1.75} aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="text-lg font-semibold leading-tight text-ink">{value}</p>
      </div>
    </div>
  );
}

function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-muted">
        {children}
      </span>
      <span className="h-px flex-1 bg-hairline" />
    </div>
  );
}
