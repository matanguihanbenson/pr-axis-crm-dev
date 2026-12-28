import { Clock } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PAY_LATE, type PayLateRow } from "@/lib/pay-late";

/** Who pays late, slowest first. The words come from the average, never a guess. */
export function PayLateTable({
  rows,
  more,
  empty,
}: {
  rows: ReadonlyArray<PayLateRow>;
  more: number;
  empty: boolean;
}) {
  return (
    <Card>
      <CardHeader
        title={PAY_LATE.title}
        icon={<Clock className="size-4" aria-hidden />}
        description={PAY_LATE.description}
      />
      <CardBody flush className="border-t border-hairline">
        {empty ? (
          <p className="p-4 text-sm text-muted">{PAY_LATE.empty}</p>
        ) : (
          <>
            {/* Five columns cannot fit a phone, so the table scrolls sideways
                instead of squeezing the client name to one letter. */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[30rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-2">
                    {PAY_LATE.columns.client}
                  </th>
                  <th scope="col" className="px-2 py-2 text-right">
                    {PAY_LATE.columns.paid}
                  </th>
                  <th scope="col" className="px-2 py-2 text-right">
                    {PAY_LATE.columns.late}
                  </th>
                  <th scope="col" className="px-2 py-2 text-right">
                    {PAY_LATE.columns.average}
                  </th>
                  <th scope="col" className="px-4 py-2">
                    {PAY_LATE.columns.word}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((row) => (
                  <tr key={row.key} className="align-top">
                    <td className="px-4 py-2 text-ink wrap-anywhere">{row.name}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-muted">{row.paidCount}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-muted">{row.lateCount}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-ink">{row.averageDays}</td>
                    <td className="px-4 py-2 text-muted wrap-anywhere">
                      <span className="text-ink">{row.word}</span>
                      {row.thinWord ? (
                        <span className="mt-0.5 block text-xs text-muted">{row.thinWord}</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <div className="space-y-1 border-t border-hairline px-4 py-2">
              <p className="text-xs text-muted">{PAY_LATE.note}</p>
              {more > 0 ? <p className="text-xs text-muted">{PAY_LATE.more(more)}</p> : null}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
