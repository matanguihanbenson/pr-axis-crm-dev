const TONES = {
  healthy: "bg-ok",
  degraded: "bg-warn",
  down: "bg-danger",
  unknown: "bg-muted",
} as const;

export type HealthState = keyof typeof TONES;

const LABELS: Record<HealthState, string> = {
  healthy: "Healthy",
  degraded: "Degraded",
  down: "Down",
  unknown: "Unknown",
};

export function StatusDot({
  state,
  label,
  showLabel = true,
}: {
  state: HealthState;
  /** A more specific label, e.g. "Last check 2 min ago". */
  label?: string;
  showLabel?: boolean;
}) {
  const text = label ?? LABELS[state];
  return (
    <span className="inline-flex items-center gap-1.5" title={text}>
      <span
        aria-hidden="true"
        className={`h-2 w-2 shrink-0 rounded-full ${TONES[state]}`}
      />
      {showLabel ? <span className="text-xs text-muted">{text}</span> : null}
      <span className="sr-only">{LABELS[state]}</span>
    </span>
  );
}
