import Link from "next/link";

/** The person's tabs are links, so Tab reaches them and Enter opens one. */
export function ContactTabs({
  tabs,
  active,
  basePath,
}: {
  tabs: Array<{ key: string; label: string }>;
  active: string;
  basePath: string;
}) {
  return (
    <nav aria-label="Person views" className="mb-4 flex flex-wrap gap-1 border-b border-hairline pb-2">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.key === "overview" ? basePath : `${basePath}?tab=${tab.key}`}
          aria-current={active === tab.key ? "page" : undefined}
          className={`touch-target flex items-center rounded-control px-3 py-1.5 text-sm ${
            active === tab.key ? "bg-raised font-semibold text-ink" : "text-muted hover:text-ink"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
