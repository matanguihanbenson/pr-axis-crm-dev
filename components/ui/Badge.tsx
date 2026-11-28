import type { ReactNode } from "react";
import { Badge as AstryxBadge } from "@astryxdesign/core/Badge";

type Tone = "neutral" | "ok" | "warn" | "danger";

const TONES: Record<Tone, "neutral" | "success" | "warning" | "error"> = {
  neutral: "neutral",
  ok: "success",
  warn: "warning",
  danger: "error",
};

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return <AstryxBadge label={children} variant={TONES[tone]} className={className} />;
}
