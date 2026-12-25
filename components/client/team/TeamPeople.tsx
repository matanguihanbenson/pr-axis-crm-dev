"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, UserPlus } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  cancelInviteAction,
  invitePersonAction,
  leaveBusinessAction,
  makeOwnerAction,
  removePersonAction,
  resendInviteAction,
} from "@/app/(client)/settings/users/actions";
import {
  TEAM_WORK_LABELS,
  TEAM_WORDS,
  roleWord,
  teamRows,
  teamWorkFor,
  teamWorkLinks,
  visibleTeamPeople,
  type PendingInvite,
  type TeamPerson,
  type TeamRole,
  type TeamWorkByPerson,
} from "@/lib/db/team";
import {
  TEAM_INVITE_LIFETIME_MS,
  pendingInviteRows,
} from "@/lib/team-seats";

function WorkItem({ label, count, href }: { label: string; count: number; href: string | null }) {
  const text = (
    <>
      {label}: <span className="tabular-nums">{count}</span>
    </>
  );
  if (href && count > 0) {
    return (
      <li>
        <Link
          href={href}
          className="inline-flex min-h-11 items-center gap-1 text-xs text-muted underline decoration-hairline underline-offset-2 hover:text-accent"
        >
          {text}
        </Link>
      </li>
    );
  }
  return (
    <li>
      <span className="inline-flex min-h-11 items-center gap-1 text-xs text-muted">{text}</span>
    </li>
  );
}

/**
 * The people list, the Owner's pending-invites list and an Owner's presses:
 * invite an address, resend or cancel a pending invite, make a Staff person an
 * Owner, remove a Staff person with an optional reason, or leave when another
 * Owner stays. A Staff member sees only their own row and no management
 * presses. Every server action shows a loading toast first and its outcome only
 * after the server answers. A refusal rolls the list back so it shows the truth.
 */
export function TeamPeople({
  people,
  invites,
  viewerId,
  viewerRole,
  work,
  dealList,
  busiestLine,
  businessName,
  timeZone,
  nowIso,
  canInvite,
  initialInviteOpen = false,
}: {
  people: TeamPerson[];
  invites: PendingInvite[];
  viewerId: string;
  viewerRole: TeamRole;
  work: TeamWorkByPerson;
  dealList: boolean;
  busiestLine: string | null;
  businessName: string;
  timeZone: string;
  nowIso: string;
  canInvite: boolean;
  initialInviteOpen?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [inviteOpen, setInviteOpen] = useState(initialInviteOpen);
  const [promoting, setPromoting] = useState<{ userId: string; name: string } | null>(null);
  const [removing, setRemoving] = useState<{ userId: string; name: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [typedName, setTypedName] = useState("");
  const [removeReason, setRemoveReason] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [inviteActionError, setInviteActionError] = useState<string | null>(null);
  const [localInvites, setLocalInvites] = useState(invites);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setLocalInvites(invites);
  }, [invites]);

  const canManage = viewerRole === "client_admin";
  const visible = visibleTeamPeople(people, viewerId, viewerRole);
  const rows = teamRows(visible, viewerId);
  const inviteRows = pendingInviteRows(localInvites, timeZone, nowIso);
  const staffCount = visible.filter((person) => person.role === "client_user").length;
  const isLastOwner = people.filter((person) => person.role === "client_admin").length < 2;

  async function submitInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const address = email.trim();
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: TEAM_WORDS.inviteLoading,
      duration: null,
    });
    try {
      const result = await invitePersonAction({ email: address });
      if (result.error) {
        setError(result.error);
        return;
      }
      setInviteOpen(false);
      setEmail("");
      toast.success(TEAM_WORDS.inviteSent(address));
      router.refresh();
    } catch {
      setError(TEAM_WORDS.inviteFailed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  async function resend(invite: PendingInvite) {
    setInviteActionError(null);
    setPending(true);
    const previous = localInvites;
    const now = Date.now();
    const optimistic: PendingInvite = {
      ...invite,
      sentAt: new Date(now).toISOString(),
      expiresAt: new Date(now + TEAM_INVITE_LIFETIME_MS).toISOString(),
    };
    setLocalInvites((current) =>
      current.map((item) => (item.id === invite.id ? optimistic : item)),
    );
    const loadingId = toast.show({
      type: "loading",
      title: TEAM_WORDS.resendLoading(invite.email),
      duration: null,
    });
    try {
      const result = await resendInviteAction({ inviteId: invite.id });
      if (result.error) {
        setLocalInvites(previous);
        setInviteActionError(result.error);
        toast.error(TEAM_WORDS.resendErrorTitle, result.error);
        return;
      }
      if (result.invite) {
        const confirmed = result.invite;
        setLocalInvites((current) =>
          current.map((item) => (item.id === invite.id ? confirmed : item)),
        );
      }
      toast.success(TEAM_WORDS.resendDone(invite.email));
      router.refresh();
    } catch {
      setLocalInvites(previous);
      setInviteActionError(TEAM_WORDS.resendFailed);
      toast.error(TEAM_WORDS.resendErrorTitle, TEAM_WORDS.resendFailed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  async function cancel(invite: PendingInvite) {
    setInviteActionError(null);
    setPending(true);
    const previous = localInvites;
    setLocalInvites((current) => current.filter((item) => item.id !== invite.id));
    const loadingId = toast.show({
      type: "loading",
      title: TEAM_WORDS.cancelLoading(invite.email),
      duration: null,
    });
    try {
      const result = await cancelInviteAction({ inviteId: invite.id });
      if (result.error) {
        setLocalInvites(previous);
        setInviteActionError(result.error);
        toast.error(TEAM_WORDS.cancelErrorTitle, result.error);
        return;
      }
      toast.success(TEAM_WORDS.cancelDone(invite.email));
      router.refresh();
    } catch {
      setLocalInvites(previous);
      setInviteActionError(TEAM_WORDS.cancelFailed);
      toast.error(TEAM_WORDS.cancelErrorTitle, TEAM_WORDS.cancelFailed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  async function promote(userId: string, name: string) {
    setActionError(null);
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: TEAM_WORDS.makeOwnerLoading(name),
      duration: null,
    });
    try {
      const result = await makeOwnerAction({ userId });
      if (result.error) {
        setActionError(result.error);
        toast.error("Role not changed", result.error);
        return;
      }
      toast.success(TEAM_WORDS.makeOwnerDone(name));
      router.refresh();
    } catch {
      setActionError(TEAM_WORDS.roleFailed);
      toast.error("Role not changed", TEAM_WORDS.roleFailed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  async function remove(userId: string, name: string, reason: string) {
    setActionError(null);
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: TEAM_WORDS.removeLoading(name),
      duration: null,
    });
    try {
      const result = await removePersonAction({
        userId,
        reason: reason.trim() || undefined,
      });
      if (result.error) {
        setActionError(result.error);
        toast.error(TEAM_WORDS.removeErrorTitle, result.error);
        return;
      }
      setRemoveReason("");
      toast.success(TEAM_WORDS.removeDone(name, businessName));
      router.refresh();
    } catch {
      setActionError(TEAM_WORDS.removeFailed);
      toast.error(TEAM_WORDS.removeErrorTitle, TEAM_WORDS.removeFailed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  async function leave() {
    setActionError(null);
    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: TEAM_WORDS.leaveLoading(businessName),
      duration: null,
    });
    try {
      const result = await leaveBusinessAction();
      if (result.error) {
        setActionError(result.error);
        toast.error(TEAM_WORDS.leaveErrorTitle, result.error);
        return;
      }
      toast.success(TEAM_WORDS.leaveDone(businessName));
      router.replace("/choose-business");
      router.refresh();
    } catch {
      setActionError(TEAM_WORDS.leaveFailed);
      toast.error(TEAM_WORDS.leaveErrorTitle, TEAM_WORDS.leaveFailed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  const typedOk =
    removing !== null &&
    typedName.trim().toLowerCase() === removing.name.trim().toLowerCase();

  return (
    <div className="space-y-3">
      {canManage ? (
        <div className="flex justify-end">
          <Button
            variant="primary"
            icon={<UserPlus className="size-4" aria-hidden />}
            className="min-h-11"
            disabled={pending || !canInvite}
            onClick={() => {
              setError(null);
              setInviteOpen(true);
            }}
          >
            Invite a person
          </Button>
        </div>
      ) : null}

      {busiestLine ? <p className="text-xs text-muted">{busiestLine}</p> : null}

      <div className="overflow-x-auto rounded-card border border-hairline bg-surface">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-hairline text-left text-xs text-muted">
              <th scope="col" className="px-4 py-2 font-medium">
                Name
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Email
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Role
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Workload
              </th>
              {canManage ? (
                <th scope="col" className="px-4 py-2">
                  <span className="sr-only">What you can do</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const counts = teamWorkFor(work, row.id);
              const links = teamWorkLinks(row.id, { dealList });
              return (
                <tr key={`person-${row.id}`} className="border-b border-hairline last:border-b-0">
                  <td className="px-4 py-3 text-ink">
                    {row.name}
                    {row.isYou ? <span className="text-muted"> (you)</span> : null}
                  </td>
                  <td className="px-4 py-3 break-words text-muted">{row.email}</td>
                  <td className="px-4 py-3 text-ink">{roleWord(row.role)}</td>
                  <td className="px-4 py-3 align-top">
                    <ul className="flex flex-wrap items-center gap-x-3">
                      <WorkItem
                        label={TEAM_WORK_LABELS.openTasks}
                        count={counts.openTasks}
                        href={links.openTasks}
                      />
                      <WorkItem
                        label={TEAM_WORK_LABELS.openDeals}
                        count={counts.openDeals}
                        href={links.openDeals}
                      />
                      <WorkItem
                        label={TEAM_WORK_LABELS.overdueTasks}
                        count={counts.overdueTasks}
                        href={links.overdueTasks}
                      />
                    </ul>
                  </td>
                  {canManage ? (
                    <td className="px-4 py-3">
                      {row.isYou ? (
                        isLastOwner ? (
                          <p className="max-w-72 text-xs text-muted">
                            {TEAM_WORDS.lastOwnerOf(businessName)}
                          </p>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="min-h-11"
                            disabled={pending}
                            onClick={() => {
                              setActionError(null);
                              setLeaving(true);
                            }}
                          >
                            {TEAM_WORDS.leaveBusiness}
                          </Button>
                        )
                      ) : row.role === "client_user" ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            className="min-h-11"
                            disabled={pending}
                            onClick={() => {
                              setActionError(null);
                              setPromoting({ userId: row.id, name: row.name });
                            }}
                          >
                            {TEAM_WORDS.makeOwner}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="min-h-11"
                            disabled={pending}
                            onClick={() => {
                              setActionError(null);
                              setTypedName("");
                              setRemoveReason("");
                              setRemoving({ userId: row.id, name: row.name });
                            }}
                          >
                            {TEAM_WORDS.remove}
                          </Button>
                        </div>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {canManage && staffCount === 0 && localInvites.length === 0 ? (
        <p className="text-xs text-muted">{TEAM_WORDS.noStaffYet}</p>
      ) : null}

      {canManage ? (
        <Card>
          <CardHeader
            title={TEAM_WORDS.pendingTitle}
            description={TEAM_WORDS.pendingDescription}
            icon={<Mail className="size-4" aria-hidden />}
          />
          <CardBody flush>
            {inviteRows.length === 0 ? (
              <p className="border-t border-hairline px-4 py-3 text-xs text-muted">
                {TEAM_WORDS.pendingEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-hairline border-t border-hairline">
                {inviteRows.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="break-words text-sm text-ink">{row.email}</p>
                      <p className="text-xs text-muted">{row.roleLabel}</p>
                      <p className="flex flex-wrap gap-x-3 text-xs text-muted">
                        <span>{row.sentLine}</span>
                        <span className={row.expired ? "text-danger" : undefined}>
                          {row.expiryLine}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-11"
                        disabled={pending}
                        onClick={() => resend(row)}
                      >
                        {TEAM_WORDS.resend}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-11"
                        disabled={pending}
                        onClick={() => cancel(row)}
                      >
                        {TEAM_WORDS.cancelInvite}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {inviteActionError ? (
              <p role="alert" className="px-4 pb-3 text-xs text-danger">
                {inviteActionError}
              </p>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {canManage && actionError ? (
        <p role="alert" className="text-xs text-danger">
          {actionError}
        </p>
      ) : null}

      {canManage ? (
        <>
          <Modal
            open={inviteOpen}
            onClose={() => {
              setInviteOpen(false);
              setError(null);
            }}
            title="Invite a person"
            description="They get their own sign-in as Staff. You can make them the Owner later."
            width="28rem"
            footer={
              <>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setInviteOpen(false);
                    setError(null);
                  }}
                  disabled={pending}
                >
                  Cancel
                </Button>
                <Button type="submit" form="invite-person" variant="primary" disabled={pending}>
                  {pending ? "Saving" : "Invite"}
                </Button>
              </>
            }
          >
            <form id="invite-person" onSubmit={submitInvite} className="space-y-3">
              <Input
                label="Email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                hint="One email with one link and a six-digit code. It works for 7 days."
                placeholder="name@example.com"
                maxLength={254}
                required
                error={error ?? undefined}
              />
            </form>
          </Modal>

          <ConfirmDialog
            open={promoting !== null}
            title={TEAM_WORDS.makeOwnerTitle}
            description={promoting ? TEAM_WORDS.makeOwnerConfirm(promoting.name) : ""}
            confirmLabel={TEAM_WORDS.makeOwner}
            onConfirm={async () => {
              if (promoting) await promote(promoting.userId, promoting.name);
            }}
            onClose={() => setPromoting(null)}
          />

          <ConfirmDialog
            open={removing !== null}
            title={TEAM_WORDS.removeTitle}
            description={
              removing ? TEAM_WORDS.removeConfirm(removing.name, businessName) : ""
            }
            confirmLabel="Remove"
            confirmDisabled={!typedOk || pending}
            onConfirm={async () => {
              if (removing) await remove(removing.userId, removing.name, removeReason);
            }}
            onClose={() => {
              setRemoving(null);
              setTypedName("");
              setRemoveReason("");
            }}
          >
            <Input
              label={removing ? TEAM_WORDS.removeTypeName(removing.name) : "Type the name"}
              value={typedName}
              onChange={(event) => setTypedName(event.target.value)}
              maxLength={120}
            />
            <Input
              label="Reason (optional)"
              value={removeReason}
              onChange={(event) => setRemoveReason(event.target.value)}
              hint={TEAM_WORDS.removeReasonHint}
              maxLength={240}
            />
          </ConfirmDialog>

          <ConfirmDialog
            open={leaving}
            title={TEAM_WORDS.leaveBusiness}
            description={TEAM_WORDS.leaveConfirm(businessName)}
            confirmLabel={TEAM_WORDS.leaveBusiness}
            onConfirm={leave}
            onClose={() => setLeaving(false)}
          />
        </>
      ) : null}

      <p className="text-xs text-muted">
        Everyone here signs in to {businessName} with their own email address.
      </p>
    </div>
  );
}
