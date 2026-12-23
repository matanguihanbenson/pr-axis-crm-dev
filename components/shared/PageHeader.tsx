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
  className,
}: {
  title?: string;
  description?: ReactNode;
  /** An InfoPopover node for this screen's feature. */
  info?: ReactNode;
  /** Status badges that belong beside the title. */
  badges?: ReactNode;
  actions?: ReactNode;
  /** Shows the Back button on a detail page, pointing at the parent screen. */
  backHref?: string;
  /** Shows the breadcrumb trail on a detail page. */
  breadcrumbs?: Crumb[];
  /** Extra classes from the page that mounts the bar. */
  className?: string;
}) {
  const trail = backHref || breadcrumbs?.length ? (
    <section className="flex min-w-0 flex-1 flex-wrap items-center gap-2" aria-label="Page navigation">
      {backHref && (
        <Button
          href={backHref}
          variant="secondary"
          size="sm"
          icon={<ArrowLeft className="size-4" aria-hidden />}
        >
          Back
        </Button>
      )}
      {!!breadcrumbs?.length && <Breadcrumbs items={breadcrumbs} hasMargin={false} />}
    </section>
  ) : null;

  return (
    <header
      className={`sticky top-0 z-20 -mx-6 mb-4 flex min-w-0 flex-col gap-1 border-b border-hairline bg-bg px-6 py-1.5 md:min-h-page-header md:justify-center ${className ?? ""}`}
    >
      {title && trail}
      {/* On a phone the title and its actions stack, so a long title, subtitle
          or set of icons cannot share one cramped line and clip. */}
      <div className="flex min-w-0 flex-col gap-y-1 md:flex-row md:flex-wrap md:items-center md:gap-x-4">
        {title ? (
          <div className={`flex min-w-0 flex-col ${actions ? "w-full md:flex-1" : "flex-1"}`}>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {/* A long name takes two lines at most, then an ellipsis, so it
                  cannot push the utilities off the right edge. */}
              <h1 className="line-clamp-2 min-w-0 break-words text-base leading-6 font-semibold text-ink">
                {title}
              </h1>
              {badges}
              {info}
            </div>
            {description ? (
              <p className="mt-0.5 w-full max-w-3xl min-w-0 text-xs leading-4 break-words text-muted [overflow-wrap:anywhere]">
                {description}
              </p>
            ) : null}
          </div>
        ) : trail}
        <div
          data-page-header-actions
          className={`flex min-w-0 max-w-full flex-wrap items-center gap-2 md:ml-auto md:justify-end ${actions ? "w-full md:w-auto md:max-w-[60%]" : ""}`}
        >
          {actions}
          <HeaderUtilities />
        </div>
      </div>
    </header>
  );
}
