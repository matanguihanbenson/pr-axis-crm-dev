"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  invitePersonAction,
  leaveBusinessAction,
  makeOwnerAction,
  removePersonAction,
} from "@/app/(client)/settings/users/actions";
import { TEAM_WORDS, roleWord, teamRows, type PendingInvite, type TeamPerson } from "@/lib/db/team";

/**
 * The people list and an Owner's presses: invite an address, make a Staff
 * person an Owner, remove a Staff person with an optional reason, or leave when
 * another Owner stays. Every server action shows a loading toast first and its
 * outcome only after the server answers. A refusal leaves the list unchanged.
 */
export function TeamPeople({
  people,
  invites,
  viewerId,
  businessName,
  initialInviteOpen = false,
}: {
  people: TeamPerson[];
  invites: PendingInvite[];
  viewerId: string;
  businessName: string;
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
  const [pending, setPending] = useState(false);
  const rows = teamRows(people, invites, viewerId);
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
      <div className="flex justify-end">
        <Button
          variant="primary"
          icon={<UserPlus className="size-4" aria-hidden />}
          className="min-h-11"
          onClick={() => {
            setError(null);
            setInviteOpen(true);
          }}
        >
          Invite a person
        </Button>
      </div>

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
              <th scope="col" className="px-4 py-2">
                <span className="sr-only">What you can do</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.kind}-${row.id}`} className="border-b border-hairline last:border-b-0">
                {row.kind === "person" ? (
                  <>
                    <td className="px-4 py-3 text-ink">
                      {row.name}
                      {row.isYou ? <span className="text-muted"> (you)</span> : null}
                    </td>
                    <td className="px-4 py-3 break-words text-muted">{row.email}</td>
                    <td className="px-4 py-3 text-ink">{roleWord(row.role)}</td>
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
                  </>
                ) : (
                  <>
                    <td className="px-4 py-3 text-muted">No name yet</td>
                    <td className="px-4 py-3 break-words text-muted">{row.email}</td>
                    <td className="px-4 py-3 text-ink">{roleWord("client_user")}</td>
                    <td className="px-4 py-3 text-xs text-muted">{TEAM_WORDS.invited}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {actionError ? (
        <p role="alert" className="text-xs text-danger">
          {actionError}
        </p>
      ) : null}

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

      <p className="text-xs text-muted">
        Everyone here signs in to {businessName} with their own email address.
      </p>
    </div>
  );
}
