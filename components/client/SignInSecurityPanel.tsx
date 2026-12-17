"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { History, LogIn, LogOut, MonitorSmartphone, ShieldCheck } from "lucide-react";
import {
  signOutOtherSessionsAction,
  signOutSessionAction,
} from "@/app/(client)/settings/security/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { formatDateTime } from "@/lib/utils/format";

export type SecuritySessionView = {
  id: string;
  label: string;
  lastActiveAt: string;
  current: boolean;
};

export type SignInEventView = {
  id: string;
  time: string;
  result: "signed_in" | "failed";
  label: string;
};

export function SignInSecurityPanel({
  initialSessions,
  events,
  timezone,
}: {
  initialSessions: SecuritySessionView[];
  events: SignInEventView[];
  timezone: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [sessions, setSessions] = useState<SecuritySessionView[]>(initialSessions);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const zone = timezone ?? undefined;

  const otherCount = sessions.filter((item) => !item.current).length;

  async function signOutOne(sessionId: string) {
    if (pendingId) return;
    setPendingId(sessionId);
    setError(null);
    try {
      const result = await signOutSessionAction(sessionId);
      if (!result.ok) {
        setError(result.error);
        toast.error("Not signed out", result.error);
        return;
      }
      setSessions((current) => current.filter((item) => item.id !== sessionId));
      toast.success("Signed out", "That device was signed out.");
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  async function signOutOthers() {
    setError(null);
    const result = await signOutOtherSessionsAction();
    if (!result.ok) {
      setError(result.error);
      toast.error("Not signed out", result.error);
      return;
    }
    setSessions((current) => current.filter((item) => item.current));
    toast.success(
      "Signed out",
      result.signedOut === 1
        ? "1 other session was signed out."
        : `${result.signedOut} other sessions were signed out.`,
    );
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p
          role="alert"
          className="rounded-control border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}

      <Card>
        <CardHeader
          title="Active sessions"
          description="Each browser or device signed in to this account."
          icon={<MonitorSmartphone className="size-4" aria-hidden />}
          action={
            <Button
              variant="secondary"
              size="sm"
              className="touch-target"
              disabled={otherCount === 0}
              onClick={() => setBulkOpen(true)}
            >
              Sign out other sessions
            </Button>
          }
        />
        <CardBody className="border-t border-hairline p-0">
          {sessions.length === 0 ? (
            <div className="p-4">
              <EmptyState
                compact
                icon={MonitorSmartphone}
                title="No active sessions"
                description="Reload the page to see the current sessions."
              />
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {sessions.map((session) => (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-ink">{session.label}</p>
                      {session.current ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-hairline px-2 py-0.5 text-xs text-muted">
                          <ShieldCheck className="size-3.5" aria-hidden />
                          This device
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted">
                      Last active {formatDateTime(session.lastActiveAt, zone)}
                    </p>
                  </div>
                  {session.current ? null : (
                    <Button
                      variant="danger"
                      size="sm"
                      className="touch-target"
                      disabled={pendingId !== null}
                      isLoading={pendingId === session.id}
                      icon={<LogOut className="size-4" aria-hidden />}
                      onClick={() => signOutOne(session.id)}
                    >
                      {pendingId === session.id ? "Signing out" : "Sign out"}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Recent sign-in activity"
          description="The last 20 sign-in attempts on this account, newest first."
          icon={<History className="size-4" aria-hidden />}
        />
        <CardBody className="border-t border-hairline p-0">
          {events.length === 0 ? (
            <div className="p-4">
              <EmptyState
                compact
                icon={LogIn}
                title="No sign-in activity yet"
                description="Sign-in attempts on this account show here for 90 days."
              />
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {events.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-ink">
                      {event.result === "signed_in" ? "Signed in" : "Failed sign-in"}
                    </p>
                    <p className="text-xs text-muted">{event.label}</p>
                  </div>
                  <p className="text-xs text-muted">{formatDateTime(event.time, zone)}</p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <ConfirmDialog
        open={bulkOpen}
        title="Sign out other sessions?"
        description="Every other browser and device signed in to this account will be signed out. Each one will need to sign in again."
        confirmLabel="Sign out other sessions"
        onConfirm={signOutOthers}
        onClose={() => setBulkOpen(false)}
      />
    </div>
  );
}
