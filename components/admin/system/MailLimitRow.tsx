"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveMailLimit } from "@/app/(admin)/admin/system/actions";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { parseMailLimitValue, type MailLimitRow as MailLimitRowModel } from "@/lib/mail/limit-rows";
import { TOAST_COPY, toastNotSaved } from "@/lib/toast";

/**
 * One limit the mail gate reads. The typed value shows at once, the toast waits
 * for the server, and a refused save puts the stored value back.
 */
export function MailLimitRow({ row, value }: { row: MailLimitRowModel; value: number | null }) {
  const router = useRouter();
  const toast = useToast();
  const savedText = value === null ? "" : String(value);
  const [text, setText] = useState(savedText);
  const [error, setError] = useState<string | null>(null);

  const { value: saved, isPending, mutate } = useOptimisticSave<number | null>({
    value,
    loading: "Saving the mail limit...",
    action: async (next) => {
      const result = await saveMailLimit(row.key, String(next));
      return { error: result.error, value: result.value };
    },
    onSuccess: (next) => {
      setError(null);
      setText(next === null ? "" : String(next));
      toast.show(TOAST_COPY.mailLimitSaved(row.label, String(next)));
      router.refresh();
    },
    onError: (detail) => {
      setText(savedText);
      setError(detail);
      toast.show(toastNotSaved(() => save()));
    },
  });

  function save() {
    const parsed = parseMailLimitValue(row, text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    mutate(parsed.value);
  }

  const unchanged = text.trim() === savedText;

  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
          {row.label}
          {saved === null ? <Badge tone="warn">Not set</Badge> : null}
        </p>
        <p className="mt-0.5 max-w-prose text-xs leading-4 text-muted">{row.controls}</p>
        {saved === null ? (
          <p className="mt-1 text-xs text-warn">Sending stops while this value is missing.</p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-1 text-xs text-danger">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex items-start gap-2 sm:shrink-0">
        <Input
          label={row.label}
          isLabelHidden
          value={text}
          onChange={(event) => setText(event.target.value)}
          inputMode="numeric"
          maxLength={9}
          autoComplete="off"
          className="w-24"
          isDisabled={isPending}
        />
        <Button
          variant="primary"
          size="sm"
          onClick={save}
          disabled={unchanged || isPending}
          isLoading={isPending}
        >
          Save
        </Button>
      </div>
    </li>
  );
}
