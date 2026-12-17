import { Store } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { MODULE_STORE_PAGE, type ModuleStoreItem } from "@/lib/module-store";

const DOT_TONES = {
  ok: "bg-ok",
  info: "bg-[var(--color-info)]",
  muted: "bg-muted",
} as const;

export function ModuleStoreView({
  items,
  error,
  pendingCode,
  onBuy,
}: {
  items: ModuleStoreItem[];
  error: string | null;
  pendingCode: string | null;
  onBuy: (item: ModuleStoreItem) => void;
}) {
  return (
    <div className="space-y-4">
      <p className="rounded-control border border-hairline bg-raised p-3 text-sm text-ink">
        {MODULE_STORE_PAGE.topLine}
      </p>

      {error ? (
        <p role="alert" className="text-xs text-danger wrap-anywhere">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          icon={Store}
          title={MODULE_STORE_PAGE.emptyTitle}
          description={MODULE_STORE_PAGE.emptyDescription}
          headingLevel={2}
        />
      ) : (
        <section aria-label={MODULE_STORE_PAGE.sectionTitle} className="space-y-2">
          <h2 className="text-sm font-semibold text-ink">{MODULE_STORE_PAGE.sectionTitle}</h2>
          <Card>
            <CardBody flush>
              <ul className="divide-y divide-hairline">
                {items.map((item) => (
                  <li
                    key={item.code}
                    className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-sm font-semibold text-ink wrap-anywhere">
                        {item.name}
                      </h3>
                      <p className="text-xs text-muted wrap-anywhere">{item.description}</p>
                      {item.priceUsd ? (
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          <p className="text-sm tabular-nums text-ink">{item.priceUsd}</p>
                          {item.pricePhp ? (
                            <p className="text-sm tabular-nums text-muted">{item.pricePhp}</p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2">
                      {item.statusLabel && item.statusTone ? (
                        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink">
                          <span
                            aria-hidden="true"
                            className={`size-2 shrink-0 rounded-full ${DOT_TONES[item.statusTone]}`}
                          />
                          {item.statusLabel}
                        </span>
                      ) : item.statusLabel ? (
                        <p className="max-w-xs text-xs text-muted wrap-anywhere">
                          {item.statusLabel}
                        </p>
                      ) : null}
                      {item.state === "available" ? (
                        <Button
                          variant="primary"
                          onClick={() => onBuy(item)}
                          disabled={pendingCode !== null}
                          isLoading={pendingCode === item.code}
                        >
                          {pendingCode === item.code
                            ? MODULE_STORE_PAGE.loading
                            : MODULE_STORE_PAGE.buy}
                        </Button>
                      ) : null}
                      {item.state === "unavailable" && !item.statusLabel ? (
                        <p className="max-w-xs text-xs text-muted wrap-anywhere">
                          {item.reason}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        </section>
      )}
    </div>
  );
}
