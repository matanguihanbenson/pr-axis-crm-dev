"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { invitePersonAction, makeOwnerAction } from "@/app/(client)/settings/users/actions";
import { TEAM_WORDS, roleWord, teamRows, type PendingInvite, type TeamPerson } from "@/lib/db/team";

/**
 * The people list and the two presses the Owner has: make a Member the Owner,
 * and invite an address. A role change is a move of the account, so it asks
 * first and reports only after the server confirms.
 */
export function TeamPeople({
  people,
  invites,
  viewerId,
  businessName,
}: {
  people: TeamPerson[];
  invites: PendingInvite[];
  viewerId: string;
  businessName: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [promoting, setPromoting] = useState<{ userId: string; name: string } | null>(null);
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
      toast.success(`${address} is on the list as invited. No email is sent yet.`);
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
      toast.success(`${name} is now the Owner.`);
      router.refresh();
    });
  }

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
                            Make Member
                          </Button>
                          <p className="max-w-64 text-xs text-muted">{TEAM_WORDS.lastOwner}</p>
                        </div>
                      ) : row.role === "client_user" ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={pending}
                          onClick={() => setPromoting({ userId: row.id, name: row.name })}
                        >
                          Make Owner
                        </Button>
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
        description="They get their own sign-in as a Member. You can make them the Owner later."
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
            placeholder="name@example.com"
            maxLength={254}
            required
            error={error ?? undefined}
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={promoting !== null}
        title="Make the new Owner"
        description={
          promoting
            ? `Make ${promoting.name} the Owner? You will become a Member, and ${promoting.name} gets the account settings and the team.`
            : ""
        }
        confirmLabel="Make Owner"
        onConfirm={async () => {
          if (promoting) promote(promoting.userId, promoting.name);
        }}
        onClose={() => setPromoting(null)}
      />

      <p className="text-xs text-muted">
        Everyone here signs in to {businessName} with their own email address.
      </p>
    </div>
  );
}
