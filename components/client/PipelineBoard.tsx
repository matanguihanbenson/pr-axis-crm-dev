import { MessageSquare } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { OpportunityCard, PipelineStage } from "@/lib/db/types";
import { formatRelative, sourceLabel } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

/**
 * The review preview's board. It reads the tenant's default pipeline and never
 * writes: the same columns and cards the client sees, with no drag, no links and
 * no create controls.
 */
export function PipelineBoard({
  stages,
  cards,
}: {
  stages: PipelineStage[];
  cards: OpportunityCard[];
}) {
  const byStage = new Map<string, OpportunityCard[]>();
  for (const stage of stages) byStage.set(stage.id, []);
  for (const card of cards) {
    byStage.get(card.stage_id)?.push(card);
  }

  return (
    <>
      <div className="hidden gap-3 md:flex">
        {stages.map((stage) => {
          const column = (byStage.get(stage.id) ?? []).sort(
            (a, b) => a.position - b.position,
          );
          return (
            <section
              key={stage.id}
              className="flex min-h-64 w-0 flex-1 flex-col rounded-card border border-hairline bg-surface"
            >
              <div className="flex items-center justify-between border-b border-hairline px-3 py-2">
                <p className="text-xs font-medium text-ink">{stage.name}</p>
                <span className="text-[0.6875rem] tabular-nums text-muted">{column.length}</span>
              </div>
              <div className="flex flex-1 flex-col gap-2 p-2">
                {column.length === 0 ? (
                  <p className="px-1 py-3 text-xs text-muted">No cards in this stage.</p>
                ) : (
                  column.map((card) => (
                    <article
                      key={card.id}
                      className="rounded-control border border-hairline bg-raised p-2.5"
                    >
                      <p className="text-sm font-medium text-ink">{card.title}</p>
                      <p className="mt-0.5 truncate text-[0.6875rem] text-muted">
                        {card.contact.company
                          ? `${card.contact.company.name} · ${card.contact.name}`
                          : card.contact.name}
                      </p>
                      {card.tags.length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {card.tags.slice(0, 3).map((tag) => (
                            <Badge key={tag}>{tag}</Badge>
                          ))}
                        </div>
                      ) : null}
                      {card.value_amount != null ? (
                        <p className="mt-1.5 text-xs font-medium tabular-nums text-ink">
                          {formatMoney(card.value_amount, card.value_currency_code)}
                        </p>
                      ) : null}
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[0.6875rem] text-muted">
                        <span>{sourceLabel(card.contact.source)}</span>
                        {card.message_count > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="size-3" aria-hidden />
                            {card.message_count}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 truncate text-[0.6875rem] text-muted">
                        {card.contact.phone ?? formatRelative(card.contact.last_activity_at)}
                      </p>
                    </article>
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>

      <div className="space-y-5 md:hidden">
        {stages.map((stage) => {
          const column = (byStage.get(stage.id) ?? []).sort(
            (a, b) => a.position - b.position,
          );
          return (
            <section key={stage.id}>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-medium text-ink">{stage.name}</h2>
                <span className="text-xs tabular-nums text-muted">{column.length}</span>
              </div>
              {column.length === 0 ? (
                <p className="rounded-control border border-dashed border-hairline px-3 py-3 text-xs text-muted">
                  No cards in this stage.
                </p>
              ) : (
                <ul className="divide-y divide-hairline rounded-card border border-hairline">
                  {column.map((card) => (
                    <li key={card.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-ink">{card.title}</span>
                        <span className="block text-[0.6875rem] text-muted">{card.contact.name}</span>
                      </span>
                      <span className="shrink-0 text-[0.6875rem] text-muted">
                        {card.value_amount != null
                          ? formatMoney(card.value_amount, card.value_currency_code)
                          : formatRelative(card.contact.last_activity_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
