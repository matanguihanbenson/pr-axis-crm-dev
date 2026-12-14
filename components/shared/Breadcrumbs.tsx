import { BreadcrumbItem, Breadcrumbs as AstryxBreadcrumbs } from "@astryxdesign/core/Breadcrumbs";

export type Crumb = { label: string; href?: string };

/** One breadcrumb trail. The last crumb is the current page, never a link. */
export function Breadcrumbs({
  items,
  hasMargin = true,
}: {
  items: Crumb[];
  /** Off when the trail shares a row with a button, where its own gap would push it out of line. */
  hasMargin?: boolean;
}) {
  return (
    <div className={`min-w-0 max-w-full wrap-anywhere [&_ol]:flex-wrap [&_li]:min-w-0 [&_li]:whitespace-normal ${hasMargin ? "mb-2" : ""}`}>
      <AstryxBreadcrumbs label="Breadcrumb" variant="supporting" separator="/">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <BreadcrumbItem
              key={`${item.label}-${index}`}
              href={!last ? item.href : undefined}
              isCurrent={last}
            >
              {item.label}
            </BreadcrumbItem>
          );
        })}
      </AstryxBreadcrumbs>
    </div>
  );
}
