import Link from "next/link";
import { Card, CardBody } from "@/components/ui/Card";
import { cn } from "@/lib/utils/cn";

export type ListSummaryTile = {
  key: string;
  label: string;
  value: string;
  detail?: string | null;
  href?: string;
  isActive?: boolean;
};

/**
 * The quiet strip of money numbers above a list. A tile with a link is a
 * filter; the page builds the hrefs so the filter survives a reload.
 */
export function ListSummaryStrip({ tiles }: { tiles: readonly ListSummaryTile[] }) {
  return (
    <Card>
      <CardBody>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map((tile) => {
            const body = (
              <>
                <p className="text-xs text-muted">{tile.label}</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-ink wrap-anywhere">{tile.value}</p>
                {tile.detail ? (
                  <p className="mt-0.5 text-xs tabular-nums text-muted wrap-anywhere">{tile.detail}</p>
                ) : null}
              </>
            );
            const frame = cn(
              "block rounded-control border px-3 py-2",
              tile.isActive ? "border-accent bg-raised" : "border-hairline bg-surface",
            );
            return tile.href ? (
              <Link
                key={tile.key}
                href={tile.href}
                aria-current={tile.isActive ? "true" : undefined}
                className={cn(frame, "min-h-11 hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent")}
              >
                {body}
              </Link>
            ) : (
              <div key={tile.key} className={frame}>
                {body}
              </div>
            );
          })}
        </div>
      </CardBody>
    </Card>
  );
}
