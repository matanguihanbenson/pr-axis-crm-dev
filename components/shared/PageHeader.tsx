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
      className={`sticky top-0 z-20 -mx-6 mb-4 flex flex-col justify-center gap-1 border-b border-hairline bg-bg px-6 py-1.5 md:min-h-page-header ${className ?? ""}`}
    >
      {title && trail}
      <div className={`flex items-center gap-2 md:gap-x-4 ${actions ? "flex-wrap md:flex-nowrap" : ""}`}>
        {title ? (
          <div className={`min-w-0 ${actions ? "w-full md:w-auto md:flex-1" : "flex-1"}`}>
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
              <p className="mt-0.5 max-w-3xl break-words text-xs leading-4 text-muted">
                {description}
              </p>
            ) : null}
          </div>
        ) : trail}
        <div
          data-page-header-actions
          className={`ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2 ${actions ? "w-full md:w-auto md:max-w-[60%]" : ""}`}
        >
          {actions}
          <HeaderUtilities />
        </div>
      </div>
    </header>
  );
}
