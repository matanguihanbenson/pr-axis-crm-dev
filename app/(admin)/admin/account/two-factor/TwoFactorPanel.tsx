"use client";

import { useState, useTransition } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import {
  disableTwoFactorAction,
  startTwoFactorAction,
  verifyTwoFactorAction,
  type TwoFactorStart,
} from "../actions";

type Factor = { id: string; friendlyName: string };

export function TwoFactorPanel({ factors }: { factors: Factor[] }) {
  const [setup, setSetup] = useState<TwoFactorStart | null>(null);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const on = factors.length > 0;

  function begin() {
    setMessage(null);
    startTransition(async () => {
      const result = await startTwoFactorAction();
      if (result.error) {
        setMessage({ tone: "error", text: result.error });
        toast.show(toastFailed("start two-factor setup", result.error));
        return;
      }
      setSetup(result);
    });
  }

  function verify() {
    const factorId = setup?.factorId;
    if (!factorId) return;
    setMessage(null);
    startTransition(async () => {
      const result = await verifyTwoFactorAction(factorId, code);
      if (result.error) {
        setMessage({ tone: "error", text: result.error });
        toast.show(toastFailed("turn on two-factor", result.error));
        return;
      }
      setSetup(null);
      setCode("");
      setMessage({ tone: "ok", text: result.notice ?? "Two-factor authentication is on." });
      toast.show(TOAST_COPY.twoFactorOn());
    });
  }

  function disable(factorId: string) {
    setMessage(null);
    startTransition(async () => {
      const result = await disableTwoFactorAction(factorId);
      setConfirmOff(false);
      setMessage({
        tone: result.error ? "error" : "ok",
        text: result.error ?? result.notice ?? "Two-factor authentication is off.",
      });
      toast.show(
        result.error ? toastFailed("turn off two-factor", result.error) : TOAST_COPY.twoFactorOff(),
      );
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-1.5 text-sm text-ink">
          {on ? <ShieldCheck className="size-4" aria-hidden /> : <ShieldOff className="size-4" aria-hidden />}
          {on ? "On" : "Off"}
        </span>
        {on ? <Badge tone="ok">Protected</Badge> : <Badge tone="neutral">Not set up</Badge>}
        {!on && !setup ? (
          <Button type="button" variant="primary" onClick={begin} disabled={pending}>
            {pending ? "Starting..." : "Set up two-factor"}
          </Button>
        ) : null}
      </div>

      {on ? (
        <ul className="space-y-2">
          {factors.map((factor) => (
            <li
              key={factor.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-hairline px-3 py-2"
            >
              <span className="text-sm text-ink">{factor.friendlyName}</span>
              {confirmOff ? (
                <span className="flex items-center gap-2">
                  <span className="text-xs text-muted">Turn it off?</span>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => disable(factor.id)}
                    disabled={pending}
                  >
                    Turn off
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmOff(false)}
                    disabled={pending}
                  >
                    Cancel
                  </Button>
                </span>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfirmOff(true)}
                  disabled={pending}
                >
                  Turn off
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {setup ? (
        <div className="space-y-3 rounded-control border border-hairline p-3">
          <p className="text-sm text-ink">
            In your authenticator app, add an account with this key, then enter the 6-digit code it
            shows.
          </p>
          <p className="break-all rounded-control bg-surface px-3 py-2 font-mono text-xs text-ink">
            {setup.secret}
          </p>
          <p className="break-all text-[0.6875rem] text-muted">{setup.uri}</p>
          <Input
            label="6-digit code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            maxLength={6}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="primary" onClick={verify} disabled={pending}>
              {pending ? "Checking..." : "Turn on two-factor"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setSetup(null);
                setCode("");
                setMessage(null);
              }}
              disabled={pending}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {message ? (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={message.tone === "error" ? "text-sm text-danger" : "text-sm text-muted"}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
