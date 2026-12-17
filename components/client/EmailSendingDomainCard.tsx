"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Clock, Globe } from "lucide-react";
import {
  checkSendingDomainAction,
  saveSendingDomainAction,
} from "@/app/(client)/settings/emails/actions";
import { useToast } from "@/components/shared/useToast";
import { CopyButton } from "@/components/shared/CopyButton";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import type { SendingDomainView } from "@/lib/mail/domain-view";

const RECORD_LABEL: Record<string, string> = {
  spf: "SPF",
  dkim: "DKIM",
  dmarc: "DMARC",
};

export function EmailSendingDomainCard({
  initialView,
  canWrite,
  suggestedDomain,
}: {
  initialView: SendingDomainView | null;
  canWrite: boolean;
  suggestedDomain: string | null;
}) {
  const toast = useToast();
  const [view, setView] = useState<SendingDomainView | null>(initialView);
  const [domain, setDomain] = useState(initialView?.domain ?? suggestedDomain ?? "");
  const [pending, setPending] = useState<"save" | "check" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const typed = domain.trim().toLowerCase();
  const saved = view?.domain ?? "";
  const canSave = canWrite && pending === null && typed !== "" && typed !== saved;
  const canCheck = canWrite && pending === null && view !== null && typed === saved;

  async function save() {
    if (!canSave) return;
    setPending("save");
    setError(null);
    setNotice(null);
    try {
      const result = await saveSendingDomainAction({ domain });
      if (result.view) setView(result.view);
      if (!result.ok) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      if (result.view) setDomain(result.view.domain);
      setNotice("Domain saved. Add the DNS records below, then press Check domain.");
      toast.success("Domain saved", "Add the DNS records, then press Check domain.");
    } finally {
      setPending(null);
    }
  }

  async function check() {
    if (!canCheck) return;
    setPending("check");
    setError(null);
    setNotice(null);
    try {
      const result = await checkSendingDomainAction();
      if (result.view) setView(result.view);
      if (!result.ok) {
        setError(result.error);
        toast.error("Not checked", result.error);
        return;
      }
      if (result.view?.state === "verified") {
        setNotice("Domain verified. This business can send email from this domain.");
        toast.success("Domain verified", "This business can send email from this domain.");
      } else if (result.view) {
        setNotice("Waiting for DNS records. Add the missing records, then press Check domain.");
        toast.info("Waiting for DNS records", "Add the missing records, then press Check domain.");
      }
    } finally {
      setPending(null);
    }
  }

  const failedByDns = view?.state === "failed" && Boolean(view.lastError) && !view.lastError?.startsWith("missing:");
  const missing =
    view?.state === "failed" && view.lastError?.startsWith("missing:")
      ? view.records
          .filter((record) =>
            record.key === "spf" ? !view.spf : record.key === "dkim" ? !view.dkim : !view.dmarc,
          )
          .map((record) => RECORD_LABEL[record.key] ?? record.key)
      : [];

  const stateLabel =
    view?.state === "verified"
      ? "Verified"
      : view?.state === "failed"
        ? "Waiting for DNS records"
        : view?.state === "checking"
          ? "Checking"
          : "Not checked yet";

  return (
    <Card>
      <CardHeader
        title="Sending domain"
        description="Add the domain your business sends from, then confirm its DNS records."
        icon={<Globe className="size-4" aria-hidden />}
      />
      <CardBody className="space-y-4 border-t border-hairline pt-4">
        {!canWrite ? (
          <p className="text-sm text-muted">
            Only the business owner can change the sending domain. You can read its state and
            records here.
          </p>
        ) : null}

        <p className="text-xs text-muted">
          Type your domain: the part after the @ in your business email, such as acme.com in
          hello@acme.com, or the name in your website address. A free mailbox such as gmail.com or
          yahoo.com cannot be verified, because you cannot add DNS records to it.
        </p>

        <div className="flex flex-wrap items-end gap-2">
          <Input
            label="Sending domain"
            value={domain}
            maxLength={253}
            isDisabled={!canWrite || pending !== null}
            hint={suggestedDomain ? `From your business contact: ${suggestedDomain}` : undefined}
            onChange={(event) => {
              setDomain(event.target.value);
              setError(null);
              setNotice(null);
            }}
          />
          <Button
            variant="secondary"
            onClick={save}
            disabled={!canSave}
            isLoading={pending === "save"}
          >
            {pending === "save" ? "Saving" : "Save domain"}
          </Button>
          <Button
            variant="primary"
            onClick={check}
            disabled={!canCheck}
            isLoading={pending === "check"}
          >
            {pending === "check" ? "Checking" : "Check domain"}
          </Button>
        </div>

        {canWrite && view && typed !== saved ? (
          <p className="text-xs text-muted">Press Save domain, then press Check domain.</p>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        {notice ? <p className="text-sm text-ok">{notice}</p> : null}

        {view ? (
          <div className="space-y-3 rounded-control border border-hairline p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-hairline px-2.5 py-0.5 text-xs font-medium text-ink">
                {view.state === "verified" ? (
                  <CheckCircle2 className="size-3.5 text-ok" aria-hidden />
                ) : view.state === "failed" ? (
                  <AlertCircle className="size-3.5 text-danger" aria-hidden />
                ) : (
                  <Clock className="size-3.5 text-muted" aria-hidden />
                )}
                {stateLabel}
              </span>
              <span className="text-sm font-medium text-ink">{view.domain}</span>
            </div>

            {view.state === "failed" && missing.length > 0 ? (
              <p className="text-sm text-danger">Still missing: {missing.join(", ")}.</p>
            ) : null}
            {failedByDns ? (
              <p className="text-sm text-danger">
                We could not read the domain records. Nothing changed. Try again in a minute.
              </p>
            ) : null}
            {view.state === "verified" ? (
              <p className="text-sm text-ink">
                This domain is verified. This business can send email from this domain.
              </p>
            ) : null}
            {view.state === "not_checked" ? (
              <p className="text-sm text-muted">
                Add the records below at your domain provider, then press Check domain.
              </p>
            ) : null}
            {view.state === "checking" ? (
              <p className="text-sm text-muted">A check is running. Look again in a moment.</p>
            ) : null}

            <ul className="space-y-3">
              {view.records.map((record) => (
                <li key={record.key} className="rounded-control border border-hairline p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {RECORD_LABEL[record.key] ?? record.key} record
                    </p>
                    <span className="text-xs text-muted">Type: {record.type}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">{record.purpose}</p>
                  <div className="mt-2 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-12 text-xs text-muted">Name</span>
                      <code className="min-w-0 flex-1 rounded-control border border-hairline bg-raised px-2 py-1 text-xs wrap-anywhere text-ink">
                        {record.name}
                      </code>
                      <CopyButton value={record.name} label="Copy name" />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-12 text-xs text-muted">Value</span>
                      <code className="min-w-0 flex-1 rounded-control border border-hairline bg-raised px-2 py-1 text-xs wrap-anywhere text-ink">
                        {record.value}
                      </code>
                      <CopyButton value={record.value} label="Copy value" />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
