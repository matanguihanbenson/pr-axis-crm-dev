import Link from "next/link";
import type { ReactNode } from "react";

export function LinkedRecordLink({
  label,
  href,
  icon,
  children,
}: {
  label: string;
  href: string | null;
  icon: ReactNode;
  children: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      {href ? (
        <Link
          href={href}
          className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm text-accent underline-offset-2 hover:underline focus-visible:underline"
        >
          <span aria-hidden className="shrink-0">
            {icon}
          </span>
          <span className="wrap-anywhere">{children}</span>
        </Link>
      ) : (
        <p className="flex min-h-11 items-center text-sm text-muted">{children}</p>
      )}
    </div>
  );
}
