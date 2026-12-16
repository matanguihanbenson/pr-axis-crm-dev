"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Trash2, Upload } from "lucide-react";
import {
  removeCompanyLogoAction,
  uploadCompanyLogoAction,
} from "@/app/(client)/companies/logo-actions";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { toastFailed } from "@/lib/toast";

type LogoArgs =
  | { kind: "upload"; file: File; previewUrl: string }
  | { kind: "remove" };

/** The company logo with an immediate preview and rollback on a failed save. */
export function CompanyLogoControl({
  companyId,
  companyName,
  logoUrl,
  canEdit,
}: {
  companyId: string;
  companyName: string;
  logoUrl: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [saved, setSaved] = useState<string | null>(logoUrl);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSaved(logoUrl);
  }, [logoUrl]);

  const {
    value: shownLogo,
    isPending: pending,
    mutate,
  } = useOptimisticSave<string | null, LogoArgs>({
    value: saved,
    loading: "Saving the logo...",
    action: async (_next, args) => {
      if (args.kind === "upload") {
        const form = new FormData();
        form.set("logo", args.file);
        const result = await uploadCompanyLogoAction(companyId, form);
        return result.error
          ? { error: result.error }
          : { error: null, value: result.value ?? null };
      }
      const result = await removeCompanyLogoAction(companyId);
      return result.error
        ? { error: result.error }
        : { error: null, value: result.value ?? null };
    },
    onSuccess: (next, args) => {
      if (args.kind === "upload") URL.revokeObjectURL(args.previewUrl);
      setSaved(next);
      setError(null);
      if (args.kind === "upload") {
        toast.success("Logo saved", `${companyName}'s logo was saved.`);
      } else {
        toast.success("Logo removed", `${companyName}'s logo was removed.`);
      }
      router.refresh();
    },
    onError: (detail, args) => {
      if (args.kind === "upload") URL.revokeObjectURL(args.previewUrl);
      setError(detail);
      toast.show(toastFailed("save the logo", detail));
    },
  });

  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const previewUrl = URL.createObjectURL(file);
    setError(null);
    mutate(previewUrl, { kind: "upload", file, previewUrl });
    event.target.value = "";
  }

  function remove() {
    setError(null);
    mutate(null, { kind: "remove" });
  }

  return (
    <div className="flex min-w-16 max-w-44 flex-col items-start gap-1.5">
      <div className="flex size-16 items-center justify-center overflow-hidden rounded-control border border-hairline bg-surface">
        {shownLogo ? (
          <img
            src={shownLogo}
            alt={`${companyName} logo`}
            className="size-full object-contain"
          />
        ) : (
          <Building2 className="size-6 text-muted" aria-hidden />
        )}
      </div>
      {canEdit ? (
        <div className="flex items-center gap-1">
          <label
            title="Upload logo"
            className={`inline-flex size-11 cursor-pointer items-center justify-center rounded-control border border-hairline text-muted hover:text-ink focus-within:ring-2 focus-within:ring-accent ${
              pending ? "pointer-events-none opacity-50" : ""
            }`}
          >
            <Upload className="size-4" aria-hidden />
            <span className="sr-only">Upload logo</span>
            <input
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              disabled={pending}
              onChange={choose}
              aria-label="Upload logo"
            />
          </label>
          {shownLogo ? (
            <button
              type="button"
              title="Remove logo"
              aria-label="Remove logo"
              disabled={pending}
              onClick={remove}
              className="inline-flex size-11 items-center justify-center rounded-control border border-hairline text-muted hover:text-danger disabled:opacity-50"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="max-w-44 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
