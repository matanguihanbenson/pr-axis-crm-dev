"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { HelpText } from "@/features/help/components/HelpText";
import type { HelpArticle } from "@/lib/guides-content";

/** The width of the phone set of pictures. The wide set is every other width. */
const NARROW = 390;
const NARROW_QUERY = "(max-width: 47.99rem)";

/**
 * The step player under an article: one real screenshot, its step number, its
 * sentence, and Previous and Next step. The reader picks no width: the player
 * shows the set taken at the width of their screen, and the caption says the
 * width in words. The steps stay in a plain list under the player, so the
 * article reads without the control.
 */
export function HelpStepPlayer({
  article,
  idPrefix = "help",
}: {
  article: HelpArticle;
  /** A unique prefix when more than one article is on the page. */
  idPrefix?: string;
}) {
  const shots = article.shots ?? [];
  const [at, setAt] = useState(0);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(NARROW_QUERY);
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  if (shots.length === 0 || article.steps.length === 0) return null;
  const last = article.steps.length - 1;
  const index = Math.min(at, last);
  const step = article.steps[index];
  if (!step) return null;
  const widths = shots
    .filter((shot) => shot.step === index + 1)
    .map((shot) => shot.width);
  const wanted = narrow && widths.includes(NARROW) ? NARROW : Math.max(...widths);
  const picture = shots.find((shot) => shot.step === index + 1 && shot.width === wanted);
  if (!picture) return null;

  return (
    <section className="mt-6" aria-labelledby={`${idPrefix}-player`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={`${idPrefix}-player`} className="text-sm font-semibold text-ink">
          See the step
        </h2>
        <p className="text-xs tabular-nums text-muted">
          Step {index + 1} of {article.steps.length}
        </p>
      </div>
      <figure className="mt-2 overflow-hidden rounded-control border border-hairline">
        {/* The picture is a screenshot of the signed-in app at the stated width. */}
        <img
          src={picture.src}
          alt={picture.alt}
          width={picture.width}
          className="block h-auto w-full"
        />
        <figcaption className="border-t border-hairline px-3 py-2 text-xs text-muted">
          Screenshot taken at {picture.width} px wide.
        </figcaption>
      </figure>
      <div className="mt-2" aria-live="polite">
        <p className="text-sm leading-relaxed text-ink">
          <HelpText text={step.text} />
        </p>
        {step.see ? (
          <p className="mt-1 text-xs text-muted">
            You see: <HelpText text={step.see} />
          </p>
        ) : null}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setAt(Math.max(0, index - 1))}
          disabled={index === 0}
          className="flex min-h-11 items-center gap-1 rounded-control border border-hairline px-3 text-sm text-ink disabled:text-muted disabled:opacity-60"
        >
          <ChevronLeft className="size-4" aria-hidden />
          Previous step
        </button>
        <button
          type="button"
          onClick={() => setAt(Math.min(last, index + 1))}
          disabled={index === last}
          className="flex min-h-11 items-center gap-1 rounded-control border border-hairline px-3 text-sm text-ink disabled:text-muted disabled:opacity-60"
        >
          Next step
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">
        The controls show only the width of this screen. The same steps are below in a plain list, with
        a picture for each one.
      </p>
      <details className="mt-3 border-t border-hairline pt-3">
        <summary className="min-h-11 cursor-pointer text-sm text-ink">All the steps in words</summary>
        <ol className="mt-2 space-y-2">
          {article.steps.map((entry, order) => (
            <li key={order} className="flex gap-2 text-sm leading-relaxed text-ink">
              <span className="tabular-nums text-muted">{order + 1}.</span>
              <span>
                <HelpText text={entry.text} />
                {entry.see ? (
                  <span className="mt-1 block text-xs text-muted">
                    You see: <HelpText text={entry.see} />
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
