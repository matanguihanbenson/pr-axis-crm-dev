"use client";

import { Switch } from "@astryxdesign/core/Switch";
import { useAppearance } from "./AppearanceProvider";

export function ThemeModeSwitcher({ isCompact = false }: { isCompact?: boolean }) {
  const { mode, canWrite, pending, setMode } = useAppearance();

  return (
    <Switch
      label="Dark mode"
      value={mode === "dark"}
      onChange={(next) => setMode(next ? "dark" : "light")}
      isDisabled={!canWrite}
      isLoading={pending}
      size="sm"
      disabledMessage="Only the account admin can change the appearance."
      {...(isCompact
        ? { isLabelHidden: true }
        : {
            labelPosition: "start",
            labelSpacing: "spread",
            width: "100%",
          })}
    />
  );
}
