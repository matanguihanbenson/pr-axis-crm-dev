import type { ReactNode } from "react";

export function FactList({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="@container">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="grid grid-cols-1 items-baseline gap-x-3 gap-y-0.5 border-b border-hairline py-2 first:pt-0 last:border-b-0 last:pb-0 @xs:grid-cols-3"
        >
          <dt className="text-xs wrap-anywhere text-muted">{label}</dt>
          <dd className="min-w-0 text-sm wrap-anywhere text-ink @xs:col-span-2">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
