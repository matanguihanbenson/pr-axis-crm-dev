"use client";

import { useMemo, useState } from "react";
import { SearchX, Store } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Modal } from "@/components/shared/Modal";
import { SearchField } from "@/components/shared/SearchField";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  ALL_MODULE_STORE_CATEGORIES,
  filterModuleStoreItems,
  MODULE_STORE_PAGE,
  moduleStoreCategories,
  splitModuleStoreItems,
  type ModuleStoreCategoryFilter,
  type ModuleStoreItem,
} from "@/lib/module-store";
import { MODULE_STORE_COPY } from "@/lib/payments/module-store";
import { cn } from "@/lib/utils/cn";

type CategoryTab = ModuleStoreCategoryFilter;

function StateBadge({ item }: { item: ModuleStoreItem }) {
  if (item.state === "available" && item.priceUsd) {
    return (
      <span className="inline-flex shrink-0 flex-col items-end gap-0.5 rounded-control border border-hairline bg-raised px-2 py-1 text-right">
        <span className="text-xs font-semibold tabular-nums text-ink">{item.priceUsd}</span>
        {item.pricePhp ? (
          <span className="text-xs tabular-nums text-muted">{item.pricePhp}</span>
        ) : null}
      </span>
    );
  }
  if (item.statusLabel) {
    return (
      <Badge tone={item.statusTone === "ok" ? "ok" : "neutral"} className="shrink-0">
        {item.statusLabel}
      </Badge>
    );
  }
  return null;
}

function ModuleCard({
  item,
  pendingCode,
  onBuy,
  onOpen,
}: {
  item: ModuleStoreItem;
  pendingCode: string | null;
  onBuy: (item: ModuleStoreItem) => void;
  onOpen: (item: ModuleStoreItem) => void;
}) {
  const initial = item.name.trim().charAt(0).toUpperCase() || "M";
  const showReason = item.state === "unavailable" && !item.statusLabel && item.reason;

  return (
    <article className="relative flex h-full flex-col rounded-card border border-hairline bg-surface p-4 transition-colors hover:border-muted/40 focus-within:border-accent">
      <div className="flex items-start justify-between gap-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-control bg-accent/15 text-sm font-semibold text-accent"
        >
          {initial}
        </span>
        <StateBadge item={item} />
      </div>

      <p className="mt-3 text-xs wrap-anywhere text-muted">{item.categoryLabel}</p>
      <h3 className="mt-1 text-base leading-6 font-semibold text-ink">
        <button
          type="button"
          onClick={() => onOpen(item)}
          className="min-h-11 text-left wrap-anywhere after:absolute after:inset-0 after:rounded-card focus-visible:outline-none"
        >
          {item.name}
        </button>
      </h3>
      <p className="mt-1 text-sm leading-relaxed wrap-anywhere text-muted">{item.benefit}</p>

      {item.state === "available" || showReason ? (
        <div className="relative z-10 mt-auto flex flex-wrap items-end justify-between gap-3 pt-4">
          {item.state === "available" ? (
            <Button
              variant="primary"
              className="min-h-11 max-w-full whitespace-normal"
              onClick={() => onBuy(item)}
              disabled={pendingCode !== null}
              isLoading={pendingCode === item.code}
            >
              {pendingCode === item.code ? MODULE_STORE_PAGE.loading : MODULE_STORE_PAGE.buyOnce}
            </Button>
          ) : showReason ? (
            <p className="max-w-full text-xs wrap-anywhere text-muted">{item.reason}</p>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function ModuleDetailBody({ item }: { item: ModuleStoreItem }) {
  return (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed wrap-anywhere text-ink">{item.benefit}</p>

      {item.gives ? (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-ink">{MODULE_STORE_PAGE.getsLabel}</h3>
          <p className="text-sm leading-relaxed wrap-anywhere text-muted">{item.gives}</p>
        </section>
      ) : null}

      {item.state === "in_plan" || item.state === "bought" ? (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-ink">
            {MODULE_STORE_PAGE.detailPlanHeading}
          </h3>
          {item.state === "bought" ? (
            <p className="text-sm font-medium text-ink">{MODULE_STORE_COPY.boughtOnce}</p>
          ) : null}
          {item.includedPlanLine ? (
            <p className="text-sm wrap-anywhere text-ink">{item.includedPlanLine}</p>
          ) : item.state === "bought" ? (
            <p className="text-sm wrap-anywhere text-ink">{MODULE_STORE_COPY.keptForGood}</p>
          ) : null}
          <p className="text-xs leading-relaxed wrap-anywhere text-muted">
            {MODULE_STORE_COPY.staysAfterPlanChange}
          </p>
        </section>
      ) : null}

      {item.priceUsd ? (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-ink">{MODULE_STORE_COPY.oneTimePrice}</h3>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="text-base font-semibold tabular-nums text-ink">{item.priceUsd}</p>
            {item.pricePhp ? (
              <p className="text-sm tabular-nums text-muted">{item.pricePhp}</p>
            ) : null}
          </div>
          {item.state === "available" || item.state === "bought" ? (
            <p className="text-xs leading-relaxed wrap-anywhere text-muted">
              {MODULE_STORE_COPY.staysAfterPlanChange}
            </p>
          ) : null}
        </section>
      ) : null}

      {item.state === "unavailable" ? (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold text-ink">
            {MODULE_STORE_PAGE.detailStatusHeading}
          </h3>
          <p className="text-sm leading-relaxed wrap-anywhere text-muted">
            {item.statusLabel ?? item.reason}
          </p>
        </section>
      ) : null}
    </div>
  );
}

export function ModuleDetail({
  item,
  pendingCode,
  onBuy,
  onClose,
}: {
  item: ModuleStoreItem | null;
  pendingCode: string | null;
  onBuy: (item: ModuleStoreItem) => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={item !== null}
      onClose={onClose}
      title={item?.name ?? ""}
      description={item?.categoryLabel}
      width="min(36rem, 100vw)"
      purpose="info"
      footer={
        item && item.state === "available" ? (
          <Button
            variant="primary"
            className="min-h-11 w-full whitespace-normal sm:w-auto"
            onClick={() => onBuy(item)}
            disabled={pendingCode !== null}
            isLoading={pendingCode === item.code}
          >
            {pendingCode === item.code ? MODULE_STORE_PAGE.loading : MODULE_STORE_PAGE.buyOnce}
          </Button>
        ) : undefined
      }
    >
      {item ? <ModuleDetailBody item={item} /> : null}
    </Modal>
  );
}

export function ModuleStoreView({
  items,
  error,
  pendingCode,
  onBuy,
  initialSearch = "",
  initialCategory = ALL_MODULE_STORE_CATEGORIES,
}: {
  items: ModuleStoreItem[];
  error: string | null;
  pendingCode: string | null;
  onBuy: (item: ModuleStoreItem) => void;
  initialSearch?: string;
  initialCategory?: CategoryTab;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [category, setCategory] = useState<CategoryTab>(initialCategory);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);

  const categories = useMemo(() => moduleStoreCategories(items), [items]);
  const visibleItems = useMemo(
    () => filterModuleStoreItems(items, { search, category }),
    [items, category, search],
  );
  const { owned: ownedItems, available: buyItems } = useMemo(
    () => splitModuleStoreItems(visibleItems),
    [visibleItems],
  );
  const selectedItem = selectedCode
    ? (items.find((item) => item.code === selectedCode) ?? null)
    : null;

  const tabOptions: Array<{ value: CategoryTab; label: string }> = [
    { value: ALL_MODULE_STORE_CATEGORIES, label: MODULE_STORE_PAGE.categories.all },
    ...categories.map((value) => ({ value, label: MODULE_STORE_PAGE.categories[value] })),
  ];

  function clearFilters() {
    setSearch("");
    setCategory(ALL_MODULE_STORE_CATEGORIES);
  }

  const grid = (
    <div className="space-y-6">
      {ownedItems.length > 0 ? (
        <section aria-labelledby="module-store-in-plan-heading" className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h2 id="module-store-in-plan-heading" className="text-base font-semibold text-ink">
              {MODULE_STORE_PAGE.inPlanOrOwnedSection}
            </h2>
            <span className="text-xs tabular-nums text-muted">
              {MODULE_STORE_PAGE.moduleCount(ownedItems.length)}
            </span>
          </div>
          <p className="text-xs wrap-anywhere text-muted">
            {MODULE_STORE_PAGE.ownedSectionLine}
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {ownedItems.map((item) => (
              <ModuleCard
                key={item.code}
                item={item}
                pendingCode={pendingCode}
                onBuy={onBuy}
                onOpen={(next) => setSelectedCode(next.code)}
              />
            ))}
          </div>
        </section>
      ) : null}

      {buyItems.length > 0 ? (
        <section aria-labelledby="module-store-buy-heading" className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h2 id="module-store-buy-heading" className="text-base font-semibold text-ink">
              {MODULE_STORE_PAGE.availableToBuySection}
            </h2>
            <span className="text-xs tabular-nums text-muted">
              {MODULE_STORE_PAGE.moduleCount(buyItems.length)}
            </span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {buyItems.map((item) => (
              <ModuleCard
                key={item.code}
                item={item}
                pendingCode={pendingCode}
                onBuy={onBuy}
                onOpen={(next) => setSelectedCode(next.code)}
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );

  return (
    <div className="space-y-5">
      <header className="rounded-card border border-hairline bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-ink">{MODULE_STORE_PAGE.title}</h2>
            <p className="mt-1 max-w-prose text-sm leading-relaxed wrap-anywhere text-muted">
              {MODULE_STORE_PAGE.topLine}
            </p>
          </div>
          <SearchField
            label={MODULE_STORE_PAGE.searchLabel}
            value={search}
            onChange={setSearch}
            placeholder={MODULE_STORE_PAGE.searchPlaceholder}
            className="w-full md:w-64"
          />
        </div>

        <div className="mt-4 overflow-x-auto">
          <div
            role="tablist"
            aria-label={MODULE_STORE_PAGE.categoriesLabel}
            className="flex w-max min-w-full gap-0.5 rounded-control border border-hairline bg-surface p-0.5"
          >
            {tabOptions.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                id={`module-store-category-${tab.value}`}
                aria-selected={category === tab.value}
                aria-controls="module-store-results"
                onClick={() => setCategory(tab.value)}
                className={cn(
                  "min-h-11 shrink-0 touch-target rounded-control px-3 py-1.5 text-xs whitespace-nowrap",
                  category === tab.value
                    ? "bg-raised font-semibold text-ink"
                    : "text-muted hover:text-ink",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {error ? (
        <p role="alert" className="text-sm wrap-anywhere text-danger">
          {error}
        </p>
      ) : null}

      <div
        id="module-store-results"
        role="tabpanel"
        aria-labelledby={`module-store-category-${category}`}
      >
        {items.length === 0 ? (
          <EmptyState
            icon={Store}
            title={MODULE_STORE_PAGE.emptyTitle}
            description={MODULE_STORE_PAGE.emptyDescription}
            headingLevel={2}
          />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={MODULE_STORE_PAGE.noMatchesTitle}
            description={MODULE_STORE_PAGE.noMatchesDescription}
            headingLevel={2}
            action={
              <Button
                variant="secondary"
                className="min-h-11 w-full whitespace-normal sm:w-auto"
                onClick={clearFilters}
              >
                {MODULE_STORE_PAGE.clearSearch}
              </Button>
            }
          />
        ) : (
          grid
        )}
      </div>

      <ModuleDetail
        item={selectedItem}
        pendingCode={pendingCode}
        onBuy={onBuy}
        onClose={() => {
          if (pendingCode === null) setSelectedCode(null);
        }}
      />
    </div>
  );
}
