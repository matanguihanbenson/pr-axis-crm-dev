import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { hoursText } from "@/lib/invoice-time";
import {
  TIME_BY_CLIENT_COPY,
  hourValueWords,
  timeByClientLine,
  type TimeByClientData,
} from "@/lib/report-time-clients";

/**
 * The hours of the last 30 days, by client. A row is a link to that client, and
 * the last row holds the smaller clients in one line so the block stays short.
 */
export function TimeByClientCard({ data }: { data: TimeByClientData }) {
  const rows = data.rows;
  const showsValue = data.valueCents !== null;
  const valueWords = (cents: number) => hourValueWords(cents, data.currency);
  return (
    <Card>
      <CardHeader
        title={TIME_BY_CLIENT_COPY.title}
        description={TIME_BY_CLIENT_COPY.description}
      />
      <CardBody className="space-y-2 border-t border-hairline">
        <p className="text-sm text-ink">
          {timeByClientLine({
            totalMinutes: data.totalMinutes,
            clientCount: data.clientCount,
            valueCents: data.valueCents,
            currency: data.currency,
          })}
        </p>
        {rows.length > 0 ? (
          <div className="overflow-x-auto">
          <ul className="min-w-[20rem] divide-y divide-hairline">
            <li className="flex items-center justify-between gap-3 py-1 text-xs text-muted">
              <span className="min-w-0">{""}</span>
              <span className="flex shrink-0 items-center gap-3">
                <span className="w-16 text-right">{TIME_BY_CLIENT_COPY.hours}</span>
                <span className="w-12 text-right">{TIME_BY_CLIENT_COPY.share}</span>
                {showsValue ? (
                  <span className="w-20 text-right">{TIME_BY_CLIENT_COPY.value}</span>
                ) : null}
              </span>
            </li>
            {rows.map((row) => (
              <li key={row.key}>
                <Link
                  href={row.href}
                  className="flex min-h-11 items-center justify-between gap-3 py-1 outline-none hover:bg-raised focus-visible:bg-raised"
                >
                  <span className="min-w-0 text-sm text-ink wrap-anywhere">{row.name}</span>
                  <span className="flex shrink-0 items-center gap-3 text-sm tabular-nums">
                    <span className="w-16 text-right">{hoursText(row.minutes)}</span>
                    <span className="w-12 text-right text-muted">{row.sharePercent}%</span>
                    {showsValue && row.valueCents !== null ? (
                      <span className="w-20 text-right">{valueWords(row.valueCents)}</span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
            {data.otherCount > 0 ? (
              <li className="flex min-h-11 items-center justify-between gap-3 py-1">
                <span className="min-w-0 text-sm text-ink">
                  {TIME_BY_CLIENT_COPY.everythingElse}
                </span>
                <span className="flex shrink-0 items-center gap-3 text-sm tabular-nums">
                  <span className="w-16 text-right">{hoursText(data.otherMinutes)}</span>
                  <span className="w-12 text-right text-muted">{data.otherSharePercent}%</span>
                  {showsValue && data.otherValueCents !== null ? (
                    <span className="w-20 text-right">{valueWords(data.otherValueCents)}</span>
                  ) : null}
                </span>
              </li>
            ) : null}
          </ul>
          </div>
        ) : null}
        {data.ownRateCount > 0 ? (
          <p className="text-xs text-muted">
            {data.ownRateCount === 1
              ? TIME_BY_CLIENT_COPY.ownRateOne
              : TIME_BY_CLIENT_COPY.ownRateMany(data.ownRateCount)}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
