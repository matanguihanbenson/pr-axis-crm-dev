import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import {
  boardMoney,
  dealCountWords,
  openDealCountWords,
  type BoardSummary,
  type WonSummary,
} from "@/lib/db/opportunities-board";

/** Totals above the board and list: all open deals, won this month, and each stage. */
export function PipelineStageSummary({
  summary,
  wonThisMonth,
  currency,
}: {
  summary: BoardSummary;
  wonThisMonth: WonSummary;
  currency: string | null;
}) {
  const openValue = boardMoney(summary.openAmount, currency);
  const wonValue = boardMoney(wonThisMonth.amount, currency);

  return (
    <section aria-label="Pipeline totals" className="space-y-3">
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="min-w-0">
          <CardBody>
            <dl>
              <Stat
                label="Open deals"
                value={`${openDealCountWords(summary.openCount)} · ${openValue}`}
              />
            </dl>
          </CardBody>
        </Card>
        <Card className="min-w-0">
          <CardBody>
            <dl>
              <Stat
                label="Won this month"
                value={
                  wonThisMonth.count === 0
                    ? "No deals won this month yet."
                    : `${dealCountWords(wonThisMonth.count)} · ${wonValue}`
                }
              />
            </dl>
          </CardBody>
        </Card>
      </div>
      <Card className="min-w-0">
        <CardHeader title="Open deals by stage" />
        <CardBody className="border-t border-hairline">
          {summary.columns.length === 0 ? (
            <p className="text-sm text-muted">No open stage is set yet.</p>
          ) : (
            <ul className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {summary.columns.map((stage) => (
                <li
                  key={stage.id}
                  className="min-w-0 rounded-control border border-hairline bg-raised/40 px-3 py-2"
                >
                  <p className="text-xs font-medium wrap-anywhere text-ink">{stage.name}</p>
                  {stage.count === 0 ? (
                    <p className="mt-1 text-xs text-muted">{stage.emptySentence}</p>
                  ) : (
                    <p className="mt-1 text-xs tabular-nums text-muted">
                      {openDealCountWords(stage.count)} · {boardMoney(stage.amount, currency)}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </section>
  );
}
