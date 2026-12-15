"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  listTenantInvitesForAdmin,
  removeTenantUser,
  revokeTenantInviteAction,
  setTenantUserRole,
  suspendTenantUser,
  transferTenantOwnership,
  unsuspendTenantUser,
  type TenantInviteRow,
} from "@/app/(admin)/admin/clients/actions";
import { ActionPanel } from "@/components/admin/clients/admin-actions/ActionPanel";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { tenantUserStatus, type TenantUser } from "@/lib/clients/team";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { Mail, UsersRound } from "lucide-react";

type Dialog =
  | { kind: "role"; user: TenantUser }
  | { kind: "suspend"; user: TenantUser }
  | { kind: "unsuspend"; user: TenantUser }
  | { kind: "remove"; user: TenantUser }
  | { kind: "revoke"; invite: TenantInviteRow }
  | { kind: "transfer" }
  | null;

const ROLE_LABEL = { client_admin: "Owner", client_user: "Staff user" } as const;

function displayName(user: { full_name: string | null; email: string }): string {
  return user.full_name ?? user.email;
}

function statusTone(status: "Active" | "Suspended" | "Invited") {
  if (status === "Suspended") return "danger" as const;
  if (status === "Invited") return "warn" as const;
  return "ok" as const;
}

export function UsersGroup({
  tenantId,
  businessName,
  users,
}: {
  tenantId: string;
  businessName: string;
  users: TenantUser[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [error, setError] = useState<string | null>(null);
  const [roleChoice, setRoleChoice] = useState("client_user");
  const [typedName, setTypedName] = useState("");
  const [typedBusiness, setTypedBusiness] = useState("");
  const [transferMode, setTransferMode] = useState("existing");
  const [transferUser, setTransferUser] = useState("");
  const [transferEmail, setTransferEmail] = useState("");
  const [invites, setInvites] = useState<TenantInviteRow[]>([]);
  const [invitesLoading, setInvitesLoading] = useState(true);

  const owner = users.find((user) => user.role === "client_admin") ?? null;
  const staff = users.filter((user) => user.role === "client_user");

  useEffect(() => {
    let live = true;
    setInvitesLoading(true);
    void listTenantInvitesForAdmin(tenantId).then((result) => {
      if (!live) return;
      setInvitesLoading(false);
      if (result.error) {
        setError(result.error);
        return;
      }
      setInvites(result.invites);
    });
    return () => {
      live = false;
    };
  }, [tenantId]);

  function close() {
    setDialog(null);
    setError(null);
    setTypedName("");
    setTypedBusiness("");
  }

  async function run(
    work: () => Promise<{ error: string | null }>,
    done: () => void,
    failureAction: string,
  ) {
    setError(null);
    const result = await work();
    if (result.error) {
      setError(result.error);
      toast.show(toastFailed(failureAction, result.error));
      return;
    }
    done();
    close();
    router.refresh();
  }

  async function transfer() {
    setError(null);
    const result = await transferTenantOwnership(
      tenantId,
      transferMode === "new"
        ? { email: transferEmail }
        : { userId: transferUser || staff[0]?.id },
    );
    if (result.error) {
      setError(result.error);
      toast.show(toastFailed("transfer ownership", result.error));
      return;
    }
    if (result.newOwner) {
      toast.show(TOAST_COPY.ownershipTransferred(result.newOwner, businessName));
    }
    close();
    router.refresh();
  }

  return (
    <ActionPanel
      icon={UsersRound}
      title="Users"
      description="Who can sign in for this client, their roles, and open invites."
      meta={<Badge tone="neutral">{users.length === 1 ? "1 user" : `${users.length} users`}</Badge>}
    >

      {users.length === 0 ? (
        <EmptyState
          compact
          icon={UsersRound}
          title="This client has no user accounts yet. Create one before using these actions."
        />
      ) : (
        <ul className="divide-y divide-hairline rounded-control border border-hairline">
          <li className="hidden gap-3 px-3 py-2 text-xs text-muted sm:flex">
            <span className="flex-1">Name</span>
            <span className="w-24">Role</span>
            <span className="w-24">Status</span>
            <span className="w-36">Last sign-in</span>
          </li>
          {users.map((user) => {
            const status = tenantUserStatus(user);
            const isOwner = user.role === "client_admin";
            return (
              <li key={user.id} className="space-y-2 px-3 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-ink">{displayName(user)}</p>
                    <p className="truncate text-xs text-muted">{user.email}</p>
                  </div>
                  <span className="w-24 text-xs text-ink">
                    {isOwner ? ROLE_LABEL.client_admin : ROLE_LABEL.client_user}
                  </span>
                  <span className="w-24">
                    <Badge tone={statusTone(status)}>{status}</Badge>
                  </span>
                  <span className="w-36 text-xs text-muted">
                    {user.last_sign_in_at ? formatDateTime(user.last_sign_in_at) : "Never"}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={isOwner}
                    title={
                      isOwner
                        ? "Transfer ownership before changing the owner's role."
                        : undefined
                    }
                    onClick={() => {
                      setRoleChoice(user.role === "client_admin" ? "client_user" : "client_admin");
                      setDialog({ kind: "role", user });
                    }}
                  >
                    Change role
                  </Button>
                  {status === "Suspended" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setDialog({ kind: "unsuspend", user })}
                    >
                      Unsuspend
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isOwner}
                      onClick={() => setDialog({ kind: "suspend", user })}
                    >
                      Suspend
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={isOwner}
                    title={isOwner ? "Transfer ownership before removing the owner." : undefined}
                    onClick={() => setDialog({ kind: "remove", user })}
                  >
                    Remove user
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-ink">Pending invites</h4>
        {invitesLoading ? <p className="text-sm text-muted">Loading invites.</p> : null}
        {!invitesLoading && invites.length === 0 ? (
          <EmptyState compact icon={Mail} title="No pending invites." />
        ) : null}
        {invites.length > 0 ? (
          <ul className="divide-y divide-hairline rounded-control border border-hairline">
            {invites.map((invite) => (
              <li
                key={invite.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm text-ink">{invite.email}</p>
                  <p className="text-xs text-muted">
                    {ROLE_LABEL[invite.role]} · Sent {formatDate(invite.created_at)} · Expires{" "}
                    {formatDate(invite.expires_at)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setDialog({ kind: "revoke", invite })}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <Button
        variant="secondary"
        disabled={users.length === 0}
        onClick={() => {
          setTransferMode(staff.length > 0 ? "existing" : "new");
          setTransferUser(staff[0]?.id ?? "");
          setTransferEmail("");
          setDialog({ kind: "transfer" });
        }}
      >
        Transfer ownership
      </Button>

      <ConfirmDialog
        open={dialog?.kind === "role"}
        title="Change role"
        description={
          dialog?.kind === "role" && roleChoice === "client_admin" && owner
            ? `Promoting ${displayName(dialog.user)} will demote ${displayName(owner)} to a staff user.`
            : "A staff user can use the CRM. The owner can also manage the team and the account settings."
        }
        confirmLabel="Change role"
        destructive={false}
        onClose={close}
        onConfirm={() =>
          dialog?.kind === "role"
            ? run(
                () => setTenantUserRole(tenantId, dialog.user.id, roleChoice),
                () =>
                  toast.show(
                    TOAST_COPY.roleChanged(
                      displayName(dialog.user),
                      roleChoice === "client_admin" ? "the owner" : "a staff user",
                    ),
                  ),
                "change the role",
              )
            : undefined
        }
      >
        <Select
          label="New role"
          options={[
            { value: "client_user", label: ROLE_LABEL.client_user },
            { value: "client_admin", label: ROLE_LABEL.client_admin },
          ]}
          value={roleChoice}
          onChange={setRoleChoice}
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog?.kind === "suspend"}
        title="Suspend this user?"
        description={
          dialog?.kind === "suspend"
            ? `Suspend ${displayName(dialog.user)}? Their login will lose access to ${businessName}. Their data is kept.`
            : ""
        }
        confirmLabel="Suspend"
        destructive
        onClose={close}
        onConfirm={() =>
          dialog?.kind === "suspend"
            ? run(
                () => suspendTenantUser(tenantId, dialog.user.id),
                () => toast.show(TOAST_COPY.userSuspended(displayName(dialog.user), businessName)),
                "suspend the user",
              )
            : undefined
        }
      />

      <ConfirmDialog
        open={dialog?.kind === "unsuspend"}
        title="Unsuspend this user?"
        description={
          dialog?.kind === "unsuspend"
            ? `Unsuspend ${displayName(dialog.user)}? Their login will have access to ${businessName} again.`
            : ""
        }
        confirmLabel="Unsuspend"
        destructive={false}
        onClose={close}
        onConfirm={() =>
          dialog?.kind === "unsuspend"
            ? run(
                () => unsuspendTenantUser(tenantId, dialog.user.id),
                () => toast.show(TOAST_COPY.userUnsuspended(displayName(dialog.user), businessName)),
                "unsuspend the user",
              )
            : undefined
        }
      />

      <ConfirmDialog
        open={dialog?.kind === "remove"}
        title="Remove this user?"
        description={
          dialog?.kind === "remove"
            ? `Remove ${displayName(dialog.user)} from ${businessName}? Their login will be deleted. Their work stays in the account.`
            : ""
        }
        confirmLabel="Remove user"
        destructive
        confirmDisabled={dialog?.kind !== "remove" || typedName !== displayName(dialog.user)}
        onClose={close}
        onConfirm={() =>
          dialog?.kind === "remove"
            ? run(
                () => removeTenantUser(tenantId, dialog.user.id),
                () =>
                  toast.show(
                    TOAST_COPY.userRemoved(displayName(dialog.user), businessName),
                  ),
                "remove the user",
              )
            : undefined
        }
      >
        {dialog?.kind === "remove" ? (
          <Input
            label={`Type ${displayName(dialog.user)} to confirm.`}
            value={typedName}
            onChange={(event) => setTypedName(event.target.value)}
          />
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog?.kind === "revoke"}
        title="Revoke the invite?"
        description={
          dialog?.kind === "revoke"
            ? `Revoke the invite to ${dialog.invite.email}? The link will no longer work.`
            : ""
        }
        confirmLabel="Revoke invite"
        destructive
        onClose={close}
        onConfirm={() =>
          dialog?.kind === "revoke"
            ? run(
                () => revokeTenantInviteAction(tenantId, dialog.invite.id),
                () => {
                  if (dialog.kind === "revoke") {
                    setInvites((current) => current.filter((row) => row.id !== dialog.invite.id));
                    toast.show(TOAST_COPY.inviteRevoked(dialog.invite.email));
                  }
                },
                "revoke the invite",
              )
            : undefined
        }
      />

      <ConfirmDialog
        open={dialog?.kind === "transfer"}
        title="Transfer ownership"
        description={
          owner
            ? `The current owner, ${displayName(owner)}, will become a staff user. The new owner will have full access to the account.`
            : "The new owner will have full access to the account."
        }
        confirmLabel="Transfer ownership"
        destructive
        confirmDisabled={typedBusiness !== businessName}
        onClose={close}
        onConfirm={transfer}
      >
        <div className="space-y-3">
          <Select
            label="New owner"
            options={[
              ...(staff.length > 0 ? [{ value: "existing", label: "Existing team member" }] : []),
              { value: "new", label: "New email" },
            ]}
            value={transferMode}
            onChange={setTransferMode}
          />
          {transferMode === "existing" ? (
            <Select
              label="Team member"
              options={staff.map((user) => ({
                value: user.id,
                label: `${displayName(user)} (${user.email})`,
              }))}
              value={transferUser}
              onChange={setTransferUser}
            />
          ) : (
            <Input
              label="Email"
              value={transferEmail}
              onChange={(event) => setTransferEmail(event.target.value)}
            />
          )}
          <Input
            label={`Type ${businessName} to confirm.`}
            value={typedBusiness}
            onChange={(event) => setTypedBusiness(event.target.value)}
          />
        </div>
      </ConfirmDialog>
    </ActionPanel>
  );
}
