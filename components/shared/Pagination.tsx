import Link from "next/link";

const LINK_CLASS = "touch-target inline-flex items-center rounded-control border border-hairline px-3 py-1.5 text-ink hover:bg-raised";
const OFF_CLASS = "touch-target inline-flex items-center rounded-control border border-hairline px-3 py-1.5 opacity-50";

export function Pagination({
  page,
  pages,
  href,
  label = "Pagination",
}: {
  page: number;
  pages: number;
  href: (page: number) => string;
  label?: string;
}) {
  if (pages <= 1) return null;

  return (
    <nav aria-label={label} className="flex items-center gap-2">
      {page > 1 ? (
        <Link href={href(page - 1)} className={LINK_CLASS}>
          Previous
        </Link>
      ) : (
        <span className={OFF_CLASS}>Previous</span>
      )}
      <span className="tabular-nums">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <Link href={href(page + 1)} className={LINK_CLASS}>
          Next
        </Link>
      ) : (
        <span className={OFF_CLASS}>Next</span>
      )}
    </nav>
  );
}
