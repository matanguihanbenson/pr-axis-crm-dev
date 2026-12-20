import { Notice } from "@/components/shared/ErrorBox";
import type { HelpArticle } from "@/lib/guides-content";
import { HelpStepPlayer } from "./HelpStepPlayer";
import { HelpText } from "./HelpText";

/**
 * The article text below its title: the answer first, then the steps and the
 * recovery lines. The search opens this in place, and a unique ID prefix keeps
 * the headings apart when more than one result is open.
 */
export function HelpArticleBody({
  article,
  idPrefix = "help",
}: {
  article: HelpArticle;
  idPrefix?: string;
}) {
  const stepsId = `${idPrefix}-steps`;
  const ifNotId = `${idPrefix}-if-not`;
  const nextId = `${idPrefix}-next`;

  return (
    <>
      <p className="mt-3 text-base leading-relaxed text-ink">
        <HelpText text={article.answer} />
      </p>

      {article.notBuilt ? (
        <div className="mt-4">
          <Notice title="Not in the app yet">
            <HelpText text={article.notBuilt} />
          </Notice>
        </div>
      ) : null}

      {article.steps.length > 0 ? (
        <section className="mt-6" aria-labelledby={stepsId}>
          <h2 id={stepsId} className="text-sm font-semibold text-ink">
            {article.stepsTitle ?? "Steps"}
          </h2>
          <ol className="mt-3 space-y-4">
            {article.steps.map((step, index) => (
              <li key={index} className="flex gap-3">
                <span
                  aria-hidden
                  className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-hairline text-xs tabular-nums text-muted"
                >
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-sm leading-relaxed text-ink">
                    <HelpText text={step.text} />
                  </p>
                  {step.see ? (
                    <p className="mt-1 text-xs text-muted">
                      You see: <HelpText text={step.see} />
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {article.shots && article.shots.length > 0 ? (
        <HelpStepPlayer article={article} idPrefix={idPrefix} />
      ) : null}

      {article.ifThisDoesNotWork.length > 0 ? (
        <section className="mt-6" aria-labelledby={ifNotId}>
          <h2 id={ifNotId} className="text-sm font-semibold text-ink">
            If this does not work
          </h2>
          <ul className="mt-2 space-y-2">
            {article.ifThisDoesNotWork.map((line, index) => (
              <li key={index} className="flex gap-2 text-sm leading-relaxed text-ink">
                <span aria-hidden className="text-muted">
                  -
                </span>
                <span>
                  <HelpText text={line} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6" aria-labelledby={nextId}>
        <h2 id={nextId} className="text-sm font-semibold text-ink">
          What happens next
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink">
          <HelpText text={article.whatHappensNext} />
        </p>
      </section>
    </>
  );
}
