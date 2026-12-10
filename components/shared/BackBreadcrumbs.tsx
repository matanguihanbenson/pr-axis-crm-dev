import { ArrowLeft } from "lucide-react";
import { Breadcrumbs, type Crumb } from "@/components/shared/Breadcrumbs";
import { Button } from "@/components/ui/Button";

/**
 * The bar above a detail page: a Back button and the trail on one row. The
 * trail drops its own bottom margin here, so both sit on the row's centre line
 * instead of the crumbs riding high against the button.
 */
export function BackBreadcrumbs({ href, items }: { href: string; items: Crumb[] }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <Button
        href={href}
        variant="secondary"
        size="sm"
        icon={<ArrowLeft className="size-4" aria-hidden />}
      >
        Back
      </Button>
      <Breadcrumbs items={items} hasMargin={false} />
    </div>
  );
}
