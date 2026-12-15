"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import {
  saveFoundLeadAction,
  searchFoundLeadsAction,
} from "@/app/(client)/leads/found-actions";
import { useToast } from "@/components/shared/useToast";
import { PlanLimitLine } from "@/components/shared/PlanLimitLine";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import type { PlanLimitLineModel } from "@/lib/limits";
import {
  FOUND_EMPTY,
  FOUND_MAP_NOTE,
  FOUND_PLACE_MISSING,
  FOUND_RANGES,
  FOUND_SCORE_RULE,
  type FoundPlaceRow,
  type FoundSearchResult,
} from "@/lib/found-leads";

const RANGE_OPTIONS = FOUND_RANGES.map((value) => ({
  value: String(value),
  label: `${value} km`,
}));

/**
 * The Find clients tab. The search reads the free public map, the score rule is
 * on screen, and a saved row becomes a normal lead with source Found.
 */
export function FoundLeads({
  searchLine = null,
  rowLine = null,
}: {
  searchLine?: PlanLimitLineModel | null;
  rowLine?: PlanLimitLineModel | null;
} = {}) {
  const [kind, setKind] = useState("");
  const [place, setPlace] = useState("");
  const [rangeKm, setRangeKm] = useState(5);
  const [result, setResult] = useState<FoundSearchResult | null>(null);
  const [pending, setPending] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [taken, setTaken] = useState<Set<string>>(new Set());
  const toast = useToast();

  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setResult(null);
    try {
      const next = await searchFoundLeadsAction({ kind, place, rangeKm });
      setResult(next);
      if (next.status === "over_cap" || next.status === "error" || next.status === "invalid") {
        toast.error("Search not run", next.message);
      }
    } catch {
      setResult({ status: "error", message: "The search did not finish. Try again." });
    } finally {
      setPending(false);
    }
  }

  async function save(row: FoundPlaceRow) {
    setSaving(row.placeKey);
    try {
      const next = await saveFoundLeadAction(row);
      if (next.status === "created") {
        setSaved((current) => new Set(current).add(row.placeKey));
        toast.success("Lead saved", next.message);
      } else if (next.status === "taken") {
        setTaken((current) => new Set(current).add(row.placeKey));
        toast.error("Place taken", next.message);
      } else {
        toast.error("Not saved", next.message);
      }
    } catch {
      toast.error("Not saved", "The place was not saved. Try again.");
    } finally {
      setSaving(null);
    }
  }

  const rows = result?.status === "ok" ? result.rows : [];

  return (
    <Card>
      <CardBody className="space-y-5">
        <form onSubmit={search} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.2fr_10rem_auto] lg:items-end">
            <Input
              label="Kind of business"
              value={kind}
              onChange={(event) => setKind(event.target.value)}
              hint="For example, dental clinics"
              maxLength={80}
              required
            />
            <Input
              label="Place"
              value={place}
              onChange={(event) => setPlace(event.target.value)}
              hint="For example, Cebu City"
              maxLength={80}
              required
            />
            <Select
              label="Range"
              value={String(rangeKm)}
              options={RANGE_OPTIONS}
              onChange={(value) => setRangeKm(Number(value))}
            />
            <Button
              type="submit"
              variant="primary"
              icon={<Search className="size-4" aria-hidden />}
              disabled={pending}
              isLoading={pending}
            >
              {pending ? "Searching" : "Find clients"}
            </Button>
          </div>
          <p className="text-xs text-muted">{FOUND_SCORE_RULE}</p>
        </form>

        <div className="space-y-2">
          <PlanLimitLine line={searchLine} />
          <PlanLimitLine line={rowLine} />
        </div>

        <div aria-live="polite" className="space-y-3">
          {result === null ? (
            <p className="text-sm text-muted">
              Search the free public map for a kind of business in a place. A row
              with a phone and no website is a good cold lead.
            </p>
          ) : null}

          {result?.status === "over_cap" ? (
            <p role="alert" className="text-sm text-ink">
              {result.message}
            </p>
          ) : null}

          {result?.status === "invalid" || result?.status === "error" ? (
            <p role="alert" className="text-sm text-danger">
              {result.message}
            </p>
          ) : null}

          {result?.status === "ok" ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-ink">
                  {rows.length === 0
                    ? "No places to show"
                    : `${rows.length} ${rows.length === 1 ? "place" : "places"}, best first`}
                </p>
                <p className="text-xs text-muted">
                  {result.cached
                    ? "Saved answer. This search did not use one of today's searches."
                    : result.remaining === null
                      ? ""
                      : result.remaining === 1
                        ? "1 search left today."
                        : `${result.remaining} searches left today.`}
                </p>
              </div>

              {rows.length === 0 ? (
                <div className="space-y-1">
                  {!result.placeFound ? (
                    <p className="text-sm text-ink">{FOUND_PLACE_MISSING}</p>
                  ) : null}
                  <p className="text-sm text-ink">{FOUND_EMPTY}</p>
                  <p className="text-xs text-muted">{FOUND_MAP_NOTE}</p>
                </div>
              ) : (
                <ul className="divide-y divide-hairline rounded-control border border-hairline">
                  {rows.map((row) => {
                    const isSaved = saved.has(row.placeKey);
                    const isTaken = taken.has(row.placeKey);
                    return (
                      <li
                        key={row.placeKey}
                        className="flex flex-wrap items-start gap-3 px-4 py-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold wrap-anywhere text-ink">
                              {row.name}
                            </h3>
                            <Badge tone="ok">{`Score ${row.score}`}</Badge>
                          </div>
                          <p className="text-xs wrap-anywhere text-muted">
                            {row.address ?? "No address on the map"}
                          </p>
                          <p className="text-xs wrap-anywhere text-muted">
                            {row.phone} · {row.distanceKm.toFixed(1)} km away
                          </p>
                          <p className="text-xs wrap-anywhere text-ink">{row.reason}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => save(row)}
                          disabled={isSaved || isTaken || saving === row.placeKey}
                          isLoading={saving === row.placeKey}
                        >
                          {isSaved ? "Saved" : isTaken ? "Taken" : "Save as lead"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : null}
        </div>
      </CardBody>
    </Card>
  );
}
