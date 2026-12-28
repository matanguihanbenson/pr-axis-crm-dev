import { HandCoins } from "lucide-react";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { formatMoney } from "@/lib/utils/money";
import {
  TOP_CLIENTS,
  topClientSentence,
  type TopClientsFacts,
} from "@/lib/top-clients";

/** Who pays you the most, with a plain bar for each client's share. */
export function TopClientsCard({
  facts,
  currency,
  when,
}: {
  facts: TopClientsFacts;
  currency: string | null;
  when: string;
}) {
  const sentence = topClientSentence(facts, currency, when);
  return (
    <Card>
      <CardHeader
        title={TOP_CLIENTS.title}
        icon={<HandCoins className="size-4" aria-hidden />}
        description={TOP_CLIENTS.description}
      />
      <CardBody className="border-t border-hairline">
        {facts.empty ? (
          <EmptyState compact icon={HandCoins} title={TOP_CLIENTS.empty(when)} />
        ) : (
          <>
            <ol className="divide-y divide-hairline">
              {facts.rows.map((client) => (
                <li key={client.key} className="py-3">
                  <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    {client.href ? (
                      <Link
                        href={client.href}
                        className="touch-target inline-flex min-w-0 items-center text-sm font-medium wrap-anywhere text-ink underline-offset-2 hover:text-accent hover:underline"
                      >
                        {client.name}
                      </Link>
                    ) : (
                      <span className="min-w-0 text-sm font-medium wrap-anywhere text-ink">
                        {client.name}
                      </span>
                    )}
                    <span className="shrink-0 text-right text-sm font-medium tabular-nums text-ink">
                      {formatMoney(client.amountCents / 100, currency)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <span
                      aria-hidden
                      className="h-2 min-w-0 flex-1 overflow-hidden rounded-[4px] bg-hairline"
                    >
                      <span
                        className="block h-full rounded-[4px] bg-accent"
                        style={{ width: `${client.sharePercent}%` }}
                      />
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted">
                      {TOP_CLIENTS.share(client.sharePercent)}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
            {sentence ? (
              <p className="mt-3 border-t border-hairline pt-3 text-sm text-ink wrap-anywhere">
                {facts.oneClient ? TOP_CLIENTS.oneClient(when) : sentence}
              </p>
            ) : null}
            {facts.more > 0 ? (
              <p className="mt-2 text-xs tabular-nums text-muted">
                {TOP_CLIENTS.more(facts.more)}
              </p>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
