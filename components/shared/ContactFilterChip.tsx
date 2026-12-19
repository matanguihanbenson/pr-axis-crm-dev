import Link from "next/link";

export function ContactFilterChip({
  name,
  clearHref,
}: {
  name: string | null;
  clearHref: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-1 text-sm">
      <span className="inline-flex max-w-full items-center rounded-control border border-hairline bg-raised px-2.5 py-1 text-xs text-ink wrap-anywhere">
        For {name ?? "this contact"}
      </span>
      <Link
        href={clearHref}
        className="inline-flex min-h-11 items-center rounded-control px-2 text-xs font-medium text-accent underline-offset-2 hover:underline"
      >
        Clear
      </Link>
    </div>
  );
}
