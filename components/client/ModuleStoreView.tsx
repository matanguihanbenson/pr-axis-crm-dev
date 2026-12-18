import { Store } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { MODULE_STORE_PAGE, type ModuleStoreItem } from "@/lib/module-store";
import { MODULE_STORE_COPY } from "@/lib/payments/module-store";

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
        <p role="alert" className="text-sm text-danger wrap-anywhere">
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
                    className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <h3 className="text-sm font-semibold text-ink wrap-anywhere">{item.name}</h3>
                      <p className="text-sm text-ink wrap-anywhere">{item.benefit}</p>
                      {item.gives ? (
                        <p className="text-xs text-muted wrap-anywhere">
                          <span className="font-medium text-ink">
                            {MODULE_STORE_PAGE.getsLabel}:
                          </span>{" "}
                          {item.gives}
                        </p>
                      ) : null}

                      <div className="space-y-0.5 pt-0.5">
                        {item.state === "in_plan" ? (
                          <p className="text-sm font-medium text-ink">
                            {MODULE_STORE_COPY.includedInPlan}
                          </p>
                        ) : item.state === "bought" ? (
                          <>
                            <p className="text-sm font-medium text-ink">
                              {MODULE_STORE_COPY.boughtOnce}
                            </p>
                            <p className="text-xs text-muted wrap-anywhere">
                              {MODULE_STORE_COPY.staysAfterPlanChange}
                            </p>
                          </>
                        ) : item.priceUsd ? (
                          <>
                            <p className="text-xs text-muted">{MODULE_STORE_COPY.oneTimePrice}</p>
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              <p className="text-sm font-medium tabular-nums text-ink">
                                {item.priceUsd}
                              </p>
                              {item.pricePhp ? (
                                <p className="text-sm tabular-nums text-muted">{item.pricePhp}</p>
                              ) : null}
                            </div>
                            {item.state === "available" ? (
                              <p className="text-xs text-muted wrap-anywhere">
                                {MODULE_STORE_COPY.staysAfterPlanChange}
                              </p>
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex w-full min-w-0 shrink-0 flex-wrap items-center justify-between gap-2 sm:w-auto sm:max-w-[45%] sm:justify-end">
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
                          className="min-h-11 max-w-full whitespace-normal"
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
