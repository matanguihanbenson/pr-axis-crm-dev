import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { HelpArticle } from "@/lib/guides-content";

function StepLine({ step, total }: { step: number; total: number }) {
  if (step < 1 || total < 2) return null;
  return (
    <span className="mt-0.5 block text-xs tabular-nums text-muted">
      Step {step} of {total}
    </span>
  );
}

export function HelpArticleNav({
  previous,
  next,
  position,
  total,
  hrefForArticle,
}: {
  previous?: HelpArticle;
  next?: HelpArticle;
  position: number;
  total: number;
  hrefForArticle: (article: HelpArticle) => string;
}) {
  if (!previous && !next) return null;

  return (
    <nav
      aria-label="Article order"
      className="mt-8 flex flex-col gap-2 border-t border-hairline pt-4 min-[30rem]:flex-row min-[30rem]:items-center min-[30rem]:justify-between min-[30rem]:gap-3"
    >
      {previous ? (
        <Link
          href={hrefForArticle(previous)}
          rel="prev"
          className="flex min-h-11 w-full min-w-0 items-center gap-1 rounded-control px-2 text-sm text-ink hover:bg-surface hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent min-[30rem]:w-auto"
        >
          <ChevronLeft className="size-4 shrink-0 text-muted" aria-hidden />
          <span className="min-w-0">
            <span className="block">Previous: {previous.title}</span>
            <StepLine step={position - 1} total={total} />
          </span>
        </Link>
      ) : null}
      {next ? (
        <Link
          href={hrefForArticle(next)}
          rel="next"
          className="flex min-h-11 w-full min-w-0 items-center justify-end gap-1 rounded-control px-2 text-right text-sm text-ink hover:bg-surface hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent min-[30rem]:ml-auto min-[30rem]:w-auto"
        >
          <span className="min-w-0">
            <span className="block">Next: {next.title}</span>
            <StepLine step={position + 1} total={total} />
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
        </Link>
      ) : null}
    </nav>
  );
}
