import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Breadcrumbs, type Crumb } from "@/components/shared/Breadcrumbs";
import { Button } from "@/components/ui/Button";
import { HeaderUtilities } from "./HeaderUtilities";

/**
 * The compact bar at the top of the content area, beside the sidebar. It holds
 * the page title, its info icon and its description, plus the Back button and
 * the trail on a detail page. It is full bleed, so it reads as part of the
 * shell, and it stays in place while the page scrolls.
 */
export function PageHeader({
  title,
  description,
  info,
  badges,
  actions,
  backHref,
  breadcrumbs,
}: {
  title?: string;
  description?: string;
  /** An InfoPopover node for this screen's feature. */
  info?: ReactNode;
  /** Status badges that belong beside the title. */
  badges?: ReactNode;
  actions?: ReactNode;
  /** Shows the Back button on a detail page, pointing at the parent screen. */
  backHref?: string;
  /** Shows the breadcrumb trail on a detail page. */
  breadcrumbs?: Crumb[];
}) {
  const hasTrail = Boolean(backHref) || Boolean(breadcrumbs && breadcrumbs.length > 0);

  return (
    <header className={`sticky top-0 z-20 -mx-6 mb-4 border-b border-hairline bg-bg px-6 py-1.5 ${title ? "" : "flex flex-wrap items-center justify-between gap-2"}`}>
      {hasTrail ? (
        <div className="mb-1 flex flex-wrap items-center gap-2">
          {backHref ? (
            <Button
              href={backHref}
              variant="secondary"
              size="sm"
              icon={<ArrowLeft className="size-4" aria-hidden />}
            >
              Back
            </Button>
          ) : null}
          {breadcrumbs && breadcrumbs.length > 0 ? (
            <Breadcrumbs items={breadcrumbs} hasMargin={false} />
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        {title && <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base leading-6 font-semibold text-ink">{title}</h1>
            {badges}
            {info}
          </div>
          {description ? (
            <p className="max-w-3xl text-xs leading-4 text-muted">{description}</p>
          ) : null}
        </div>}
        {/* The utilities keep the trailing edge at every width, on the title's
            own row. On a phone the group wraps inside itself, so the actions
            drop under the utilities instead of pushing the title off screen. */}
        <div className="ml-auto flex max-w-[70%] shrink-0 flex-wrap items-center justify-end gap-2">
          {actions}
          <HeaderUtilities />
        </div>
      </div>
    </header>
  );
}
