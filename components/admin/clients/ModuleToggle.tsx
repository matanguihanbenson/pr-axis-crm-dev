"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import { Switch } from "@astryxdesign/core/Switch";
import { Check } from "lucide-react";
import { toggleTenantModule } from "@/app/(admin)/admin/clients/actions";
import { useToast } from "@/components/shared/useToast";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

/**
 * The switch shows the click immediately, then falls back to the tenant's
 * stored value once the action settles, so a rejected or corrected save can
 * never leave the row showing a state the server does not have.
 */
/** How long the checkmark sits on the thumb after a saved change. */
const SAVED_MS = 1600;

export function ModuleToggle({
  tenantId,
  moduleId,
  moduleName,
  businessName,
  enabled,
}: {
  tenantId: string;
  moduleId: string;
  moduleName: string;
  businessName: string;
  enabled: boolean;
}) {
  const [on, setOn] = useOptimistic(enabled);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), SAVED_MS);
    return () => window.clearTimeout(timer);
  }, [saved]);

  function change(next: boolean) {
    setError(null);
    setSaved(false);
    startTransition(async () => {
      setOn(next);
      const result = await toggleTenantModule(tenantId, moduleId, next);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed(`turn ${moduleName} ${next ? "on" : "off"}`, result.error));
        return;
      }
      setSaved(true);
      toast.show(
        result.enabled
          ? TOAST_COPY.moduleOn(moduleName, businessName)
          : TOAST_COPY.moduleOff(moduleName, businessName),
      );
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <span className="relative inline-flex">
        <Switch
          label={`${moduleName} for this client`}
          isLabelHidden
          size="sm"
          value={on}
          onChange={(checked) => change(checked)}
          isLoading={pending}
        />
        {saved && !pending ? (
          <span
            aria-hidden="true"
            className={
              on
                ? "pointer-events-none absolute right-0.5 top-0.5 grid size-4 place-items-center"
                : "pointer-events-none absolute left-0.75 top-0.75 grid size-3.5 place-items-center"
            }
          >
            <Check size={10} strokeWidth={3} className="text-ok" />
          </span>
        ) : null}
      </span>
      {error ? (
        <p role="alert" className="max-w-56 text-right text-[11px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
