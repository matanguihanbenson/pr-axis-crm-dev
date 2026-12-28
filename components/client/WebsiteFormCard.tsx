"use client";

import { useRef, useState, useTransition } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { CopyClientLinkButton } from "@/components/client/quotes/CopyClientLinkButton";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import {
  createWebsiteFormLinkAction,
  saveWebsiteFormPageNameAction,
  turnOffWebsiteFormAction,
} from "@/app/(client)/settings/actions";
import {
  PAGE_NAME,
  WEBSITE_FORM,
  WEBSITE_FORM_PAGE,
  websiteFormPageLink,
} from "@/lib/website-form";
import { toastFailed } from "@/lib/toast";

/**
 * The one card that makes a business's website form link. The page name saves
 * at once, names its job if it runs long, and rolls back on a refusal; the copy
 * buttons are the shared ones, so every link card copies the same way.
 */
export function WebsiteFormCard({
  link,
  pageName,
  businessLinkName,
}: {
  link: string | null;
  pageName: string | null;
  businessLinkName: string;
}) {
  const [href, setHref] = useState<string | null>(link);
  const [name, setName] = useState(pageName ?? "");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const serverName = useRef(pageName ?? "");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const pageLink = websiteFormPageLink(name.trim() || businessLinkName);

  const { isPending: namePending, mutate: saveName } = useOptimisticSave<string, void>({
    value: name,
    loading: PAGE_NAME.saving,
    action: async (next) => {
      const result = await saveWebsiteFormPageNameAction(next);
      if (result.error) return { error: result.error };
      serverName.current = result.pageName ?? "";
      return { error: null, value: serverName.current };
    },
    onSuccess: (saved) => {
      setName(saved);
      setFieldError(null);
      toast.show({
        type: "success",
        title: PAGE_NAME.saved,
        message: PAGE_NAME.savedDetail(websiteFormPageLink(saved || businessLinkName)),
      });
    },
    onError: (message) => {
      setName(serverName.current);
      setFieldError(message);
      toast.show(toastFailed("save the page name", message));
    },
  });

  function make() {
    setError(null);
    setNote(null);
    startTransition(async () => {
      const result = await createWebsiteFormLinkAction();
      if (result.error || !result.link) {
        setError(result.error ?? WEBSITE_FORM.linkFailed);
        return;
      }
      setHref(result.link);
    });
  }

  function turnOff() {
    setError(null);
    setNote(null);
    setConfirming(false);
    startTransition(async () => {
      const result = await turnOffWebsiteFormAction();
      if (result.error) {
        setError(result.error);
        return;
      }
      setHref(null);
      setNote(WEBSITE_FORM.offDone);
    });
  }

  return (
    <>
      <Card>
        <CardHeader title={WEBSITE_FORM.cardTitle} description={WEBSITE_FORM.cardBody} />
        <CardBody className="space-y-4 border-t border-hairline pt-4">
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (namePending) return;
              setFieldError(null);
              saveName(name.trim());
            }}
          >
            <Input
              label={PAGE_NAME.label}
              hint={`${PAGE_NAME.hint} ${PAGE_NAME.fallback(businessLinkName)}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={40}
              error={fieldError ?? undefined}
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              className="min-h-11"
              disabled={namePending}
              isLoading={namePending}
            >
              {namePending ? PAGE_NAME.saving : PAGE_NAME.save}
            </Button>
          </form>

          <div className="space-y-1">
            <p className="text-xs text-muted">{WEBSITE_FORM_PAGE.linkLabel}</p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                readOnly
                aria-label={WEBSITE_FORM_PAGE.linkLabel}
                value={pageLink}
                className="min-h-11 min-w-0 flex-1 rounded-control border border-hairline bg-raised px-3 text-sm text-ink outline-none focus-visible:border-accent"
              />
              <CopyClientLinkButton value={pageLink} />
            </div>
            {href ? null : <p className="text-xs text-muted">{WEBSITE_FORM_PAGE.pageOff}</p>}
          </div>

          {href ? (
            <div className="space-y-1">
              <p className="text-xs text-muted">{WEBSITE_FORM_PAGE.formLinkLabel}</p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  readOnly
                  aria-label={WEBSITE_FORM_PAGE.formLinkLabel}
                  value={href}
                  className="min-h-11 min-w-0 flex-1 rounded-control border border-hairline bg-raised px-3 text-sm text-ink outline-none focus-visible:border-accent"
                />
                <CopyClientLinkButton value={href} />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="min-h-11"
                  disabled={pending}
                  onClick={() => setConfirming(true)}
                >
                  {WEBSITE_FORM.off}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="min-h-11"
              disabled={pending}
              onClick={() => void make()}
            >
              {WEBSITE_FORM.makeLink}
            </Button>
          )}
          {error ? (
            <p role="alert" className="text-xs text-muted">
              {error}
            </p>
          ) : null}
          {note ? (
            <p role="status" className="text-xs text-muted">
              {note}
            </p>
          ) : null}
        </CardBody>
      </Card>

      <ConfirmDialog
        open={confirming}
        title={WEBSITE_FORM.offTitle}
        description={WEBSITE_FORM.offBody}
        confirmLabel={WEBSITE_FORM.offConfirm}
        destructive
        onConfirm={turnOff}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
