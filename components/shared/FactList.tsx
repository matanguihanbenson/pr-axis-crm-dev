/**
 * Label above value rows on hairline rules. One implementation, so the contact
 * record and the edit page show the same facts the same way.
 */
export function FactList({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl>
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="grid gap-0.5 border-b border-hairline py-2.5 first:pt-0 last:border-b-0 last:pb-0"
        >
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="min-w-0 break-words text-sm text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
