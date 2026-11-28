"use client";

import { Check } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { cn } from "@/lib/utils/cn";
import { themeIds, themeLabels, themes } from "@/lib/themes";
import { useAppearance } from "./AppearanceProvider";
import { InfoPopover } from "./InfoPopover";
import { ThemeModeSwitcher } from "./ThemeModeSwitcher";

const INFO_BODY = {
  admin:
    "Pick how the app looks. The theme is the color family, the mode is light or dark. It changes right away, and it only changes your own view. Your clients each pick their own.",
  tenant:
    "Pick how the app looks. The theme is the color family, the mode is light or dark. It changes right away. It only changes this business's view, not any other client's.",
} as const;

export function ThemePicker() {
  const { theme, mode, scope, canWrite, pending, setTheme } = useAppearance();

  return (
    <Card>
      <CardHeader
        title="Appearance"
        info={
          <InfoPopover
            title="Appearance"
            label="Appearance"
            body={INFO_BODY[scope]}
            align="end"
          />
        }
      />
      <CardBody className="border-t border-hairline pt-4">
        <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {themeIds.map((id) => {
              const variant = themes[id][mode];
              const active = id === theme;

              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  disabled={!canWrite || pending}
                  onClick={() => setTheme(id)}
                  className={cn(
                    "rounded-card border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                    active ? "border-accent" : "border-hairline hover:border-muted/50",
                  )}
                >
                  <span
                    className="flex h-10 overflow-hidden rounded-control border border-hairline"
                    aria-hidden="true"
                  >
                    <span className="flex-1" style={{ backgroundColor: variant.bg }} />
                    <span className="flex-1" style={{ backgroundColor: variant.surface }} />
                    <span className="w-4" style={{ backgroundColor: variant.accent }} />
                  </span>
                  <span className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink">{themeLabels[id]}</span>
                    {active ? (
                      <Check size={14} strokeWidth={2} className="text-accent" aria-hidden="true" />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="rounded-card border border-hairline p-3 lg:w-44">
            <p className="mb-1 px-3 text-xs font-medium text-muted">Mode</p>
            <ThemeModeSwitcher />
          </div>
        </div>

        {!canWrite ? (
          <p className="mt-3 text-xs text-muted">Only the account admin can change the appearance.</p>
        ) : null}
      </CardBody>
    </Card>
  );
}
