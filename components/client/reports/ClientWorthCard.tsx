import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import {
  CLIENT_WORTH_COPY,
  clientWorthWord,
  type ClientWorthData,
  type ClientWorthRow,
} from "@/lib/client-worth";

const TONE = { good: "ok", thin: "warn", underwater: "danger" } as const;

function worthCells(row: ClientWorthRow, currency: string | null) {
  return {
    paid: invoiceMoneyWords(row.paidCents, currency),
    timeValue:
      row.timeValueCents === null
        ? CLIENT_WORTH_COPY.noRate
        : invoiceMoneyWords(row.timeValueCents, currency),
    left: row.leftCents === null ? null : invoiceMoneyWords(row.leftCents, currency),
    word: clientWorthWord(row.verdict),
  };
}

/**
 * What each client paid against what their time was worth. A row opens the
 * client, and the last row holds the smaller clients in one line.
 */
export function ClientWorthCard({ data }: { data: ClientWorthData }) {
  const currency = data.currency;
  return (
    <Card>
      <CardHeader
        title={CLIENT_WORTH_COPY.title}
        description={CLIENT_WORTH_COPY.description}
      />
      <CardBody className="space-y-2 border-t border-hairline">
        {data.rows.length === 0 ? (
          <p className="text-sm text-muted">{CLIENT_WORTH_COPY.empty}</p>
        ) : (
          <div className="overflow-x-auto">
          <ul className="min-w-[28rem] divide-y divide-hairline">
            <li className="flex items-center justify-between gap-3 py-1 text-xs text-muted">
              <span className="min-w-0">{" "}</span>
              <span className="flex shrink-0 items-center gap-3">
                <span className="w-20 text-right">{CLIENT_WORTH_COPY.paid}</span>
                <span className="w-24 text-right">{CLIENT_WORTH_COPY.timeValue}</span>
                <span className="w-20 text-right">{CLIENT_WORTH_COPY.left}</span>
              </span>
            </li>
            {[...data.rows, ...(data.other ? [data.other] : [])].map((row) => {
              const cells = worthCells(row, currency);
              const body = (
                <>
                  <span className="min-w-0 text-sm text-ink wrap-anywhere">{row.name}</span>
                  <span className="flex shrink-0 items-center gap-3 text-sm tabular-nums">
                    <span className="w-20 text-right">{cells.paid}</span>
                    <span className="w-24 text-right">{cells.timeValue}</span>
                    <span className="w-20 text-right">{cells.left ?? "-"}</span>
                    {cells.word ? (
                      <Badge tone={TONE[row.verdict ?? "thin"]}>{cells.word}</Badge>
                    ) : null}
                  </span>
                </>
              );
              return (
                <li key={row.key}>
                  {row.key === "other" ? (
                    <div className="flex min-h-11 items-center justify-between gap-3 py-1">
                      {body}
                    </div>
                  ) : (
                    <Link
                      href={row.href}
                      className="flex min-h-11 items-center justify-between gap-3 py-1 outline-none hover:bg-raised focus-visible:bg-raised"
                    >
                      {body}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
