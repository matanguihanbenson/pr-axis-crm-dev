"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserX } from "lucide-react";
import { closeOwnAccountAction } from "@/app/(client)/settings/account/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ACCOUNT_CLOSE_WORDS } from "@/lib/account-close";

/**
 * A client person closes their own account. The card stays in place until the
 * server confirms, so a refusal rolls nothing forward and shows its exact line.
 */
export function CloseAccountCard() {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function closeAccount() {
    setError(null);
    const loadingId = toast.show({
      type: "loading",
      title: ACCOUNT_CLOSE_WORDS.closeLoading,
      duration: null,
    });
    try {
      const result = await closeOwnAccountAction();
      if (result.error) {
        setError(result.error);
        toast.error(ACCOUNT_CLOSE_WORDS.closeErrorTitle, result.error);
        return;
      }
      toast.success(ACCOUNT_CLOSE_WORDS.closeDone, ACCOUNT_CLOSE_WORDS.closeDoneDetail);
      router.replace("/login");
      router.refresh();
    } catch {
      setError(ACCOUNT_CLOSE_WORDS.closeFailed);
      toast.error(ACCOUNT_CLOSE_WORDS.closeErrorTitle, ACCOUNT_CLOSE_WORDS.closeFailed);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
    }
  }

  return (
    <>
      <Card>
        <CardHeader
          title={ACCOUNT_CLOSE_WORDS.closeCardTitle}
          description={ACCOUNT_CLOSE_WORDS.closeCardDescription}
          icon={<UserX className="size-4" aria-hidden />}
        />
        <CardBody className="space-y-3 border-t border-hairline pt-4">
          <p className="max-w-prose text-sm text-muted">{ACCOUNT_CLOSE_WORDS.closeConfirm}</p>
          <Button
            variant="danger"
            size="sm"
            className="min-h-11"
            icon={<UserX className="size-4" aria-hidden />}
            onClick={() => {
              setError(null);
              setOpen(true);
            }}
          >
            {ACCOUNT_CLOSE_WORDS.close}
          </Button>
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </CardBody>
      </Card>

      <ConfirmDialog
        open={open}
        title={ACCOUNT_CLOSE_WORDS.closeTitle}
        description={ACCOUNT_CLOSE_WORDS.closeConfirm}
        confirmLabel={ACCOUNT_CLOSE_WORDS.close}
        onConfirm={closeAccount}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
