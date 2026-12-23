import type { ProjectRowFacts } from "@/lib/project-list";

/** One quiet line under a project row name, and nothing when both parts are null. */
export function ProjectRowLine({ facts }: { facts: ProjectRowFacts }) {
  const parts = [facts.overEstimate, facts.jobProfit].filter((part): part is string => Boolean(part));
  if (parts.length === 0) return null;
  return (
    <span className="mt-0.5 block text-xs font-normal tabular-nums text-muted">
      {parts.join(" · ")}
    </span>
  );
}
