"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MailCheck, Save } from "lucide-react";
import { saveEmailIdentityAction } from "@/app/(client)/settings/emails/actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Textarea } from "@/components/ui/Input";
import {
  EMAIL_IDENTITY_COPY,
  EMAIL_REPLY_TO_MAX,
  EMAIL_SENDER_NAME_MAX,
  EMAIL_SIGNATURE_MAX,
  fromLinePreview,
  senderNameOrDefault,
} from "@/lib/email-identity";

export function EmailIdentityCard({
  senderName: savedSenderName,
  replyTo: savedReplyTo,
  signature: savedSignature,
  businessName,
  fromAddress,
  canWrite,
}: {
  senderName: string;
  replyTo: string;
  signature: string;
  businessName: string;
  fromAddress: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [senderName, setSenderName] = useState(savedSenderName);
  const [replyTo, setReplyTo] = useState(savedReplyTo);
  const [signature, setSignature] = useState(savedSignature);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const previewName = senderNameOrDefault(senderName, businessName);

  async function save() {
    if (!canWrite || pending) return;
    setPending(true);
    setError(null);
    setNotice(null);
    setFields({});
    const loadingId = toast.show({
      type: "loading",
      title: EMAIL_IDENTITY_COPY.saving,
      duration: null,
    });
    try {
      const result = await saveEmailIdentityAction({ senderName, replyTo, signature });
      if (loadingId) toast.dismiss(loadingId);
      if (!result.ok) {
        setError(result.error);
        setFields(result.fields ?? {});
        toast.error("Not saved", result.error);
        return;
      }
      setNotice("Email settings saved.");
      toast.success("Email settings saved", "Client emails now use these values.");
      router.refresh();
    } catch {
      setError(EMAIL_IDENTITY_COPY.saveFailed);
      toast.error("Not saved", EMAIL_IDENTITY_COPY.saveFailed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="How your emails look"
        icon={<MailCheck className="size-4" aria-hidden />}
        description="The sender name, the reply-to address and the signature on the emails your business sends to clients."
      />
      <CardBody className="border-t border-hairline">
        {canWrite ? (
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="grid min-w-0 grid-cols-1 gap-4">
              <Input
                label="Sender name"
                name="senderName"
                value={senderName}
                maxLength={EMAIL_SENDER_NAME_MAX}
                onChange={(event) => setSenderName(event.target.value)}
                hint={`Leave it empty to use ${businessName}.`}
                error={fields.senderName}
              />
              <Input
                label="Reply-to address"
                name="replyTo"
                type="email"
                value={replyTo}
                maxLength={EMAIL_REPLY_TO_MAX}
                onChange={(event) => setReplyTo(event.target.value)}
                hint="Answers go to this address. Leave it empty for no reply-to."
                error={fields.replyTo}
              />
              <Textarea
                label="Signature"
                name="signature"
                value={signature}
                maxLength={EMAIL_SIGNATURE_MAX}
                onChange={(event) => setSignature(event.target.value)}
                hint="Plain lines added at the foot of each client email."
                error={fields.signature}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={save} disabled={pending} isLoading={pending} className="min-h-11">
                  <Save className="size-4" aria-hidden />
                  Save email settings
                </Button>
                {notice ? <p className="text-sm text-muted">{notice}</p> : null}
              </div>
              {error ? (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              ) : null}
            </div>
            <div className="min-w-0 rounded-control border border-hairline p-3">
              <p className="text-xs font-semibold text-muted">From line</p>
              <p className="mt-1 text-sm wrap-anywhere text-ink">
                {fromLinePreview(previewName, fromAddress)}
              </p>
              <p className="mt-4 text-xs font-semibold text-muted">Signature at the foot</p>
              {signature.trim() ? (
                <p className="mt-1 text-sm whitespace-pre-line text-ink">{signature.trim()}</p>
              ) : (
                <p className="mt-1 text-sm text-muted">No signature is added.</p>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">{EMAIL_IDENTITY_COPY.staffOnly}</p>
        )}
      </CardBody>
    </Card>
  );
}
