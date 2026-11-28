import { BreadcrumbItem, Breadcrumbs as AstryxBreadcrumbs } from "@astryxdesign/core/Breadcrumbs";

export type Crumb = { label: string; href?: string };

/** One breadcrumb trail. The last crumb is the current page, never a link. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <div className="mb-2">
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
