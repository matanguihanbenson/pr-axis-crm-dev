"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  invitePersonAction,
  makeOwnerAction,
  removePersonAction,
} from "@/app/(client)/settings/users/actions";
import { TEAM_WORDS, roleWord, teamRows, type PendingInvite, type TeamPerson } from "@/lib/db/team";

/**
 * The people list and the Owner's presses: invite an address, make a Staff
 * member the Owner, and remove a Staff member. A role move and a removal both
 * change what a person can open, so each asks first and reports only after the
 * server confirms. Every word lives in TEAM_WORDS.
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
  const [typedName, setTypedName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const rows = teamRows(people, invites, viewerId);

  function submitInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const address = email.trim();
    start(async () => {
      const result = await invitePersonAction({ email: address });
      if (result.error) {
        setError(result.error);
        return;
      }
      setInviteOpen(false);
      setEmail("");
      toast.success(TEAM_WORDS.inviteSent(address));
      router.refresh();
    });
  }

  function promote(userId: string, name: string) {
    start(async () => {
      const result = await makeOwnerAction({ userId });
      if (result.error) {
        toast.error("Role not changed", result.error);
        return;
      }
      toast.success(TEAM_WORDS.makeOwnerDone(name));
      router.refresh();
    });
  }

  function remove(userId: string, name: string) {
    start(async () => {
      const result = await removePersonAction({ userId });
      if (result.error) {
        toast.error("Not removed", result.error);
        return;
      }
      setTypedName("");
      toast.success(TEAM_WORDS.removeDone(name, businessName));
      router.refresh();
    });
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
                        <div className="space-y-1">
                          <Button variant="secondary" size="sm" disabled>
                            {TEAM_WORDS.makeStaff}
                          </Button>
                          <p className="max-w-64 text-xs text-muted">{TEAM_WORDS.lastOwner}</p>
                        </div>
                      ) : row.role === "client_user" ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={pending}
                            onClick={() => setPromoting({ userId: row.id, name: row.name })}
                          >
                            {TEAM_WORDS.makeOwner}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={pending}
                            onClick={() => {
                              setTypedName("");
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
          if (promoting) promote(promoting.userId, promoting.name);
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
        confirmDisabled={!typedOk}
        onConfirm={async () => {
          if (removing) remove(removing.userId, removing.name);
        }}
        onClose={() => {
          setRemoving(null);
          setTypedName("");
        }}
      >
        <Input
          label={removing ? TEAM_WORDS.removeTypeName(removing.name) : "Type the name"}
          value={typedName}
          onChange={(event) => setTypedName(event.target.value)}
          maxLength={120}
        />
      </ConfirmDialog>

      <p className="text-xs text-muted">
        Everyone here signs in to {businessName} with their own email address.
      </p>
    </div>
  );
}
