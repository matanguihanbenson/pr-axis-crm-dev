"use client";

import { useState, useTransition } from "react";
import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { restoreTenantModuleFeatureDefaults } from "@/app/(admin)/admin/clients/actions";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function RestoreFeaturesButton({
  tenantId,
  moduleId,
  moduleName,
  disabled = false,
}: {
  tenantId: string;
  moduleId: string;
  moduleName: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <div className="flex flex-col items-start gap-1">
        <Button
          variant="secondary"
          disabled={disabled || pending}
          icon={<RotateCcw className="size-4" />}
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
        >
          Restore defaults
        </Button>
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </div>

      <ConfirmDialog
        open={open}
        title={`Restore the default features for ${moduleName}?`}
        description="Your changes for this module will be removed."
        confirmLabel="Restore defaults"
        destructive
        onClose={() => setOpen(false)}
        onConfirm={() => {
          startTransition(async () => {
            const result = await restoreTenantModuleFeatureDefaults(tenantId, moduleId);
            if (result.error) {
              setError(result.error);
              toast.show(toastFailed("restore the default features", result.error));
              return;
            }
            toast.show(TOAST_COPY.featuresRestored(moduleName));
            router.refresh();
          });
        }}
      />
    </>
  );
}
