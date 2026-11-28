import {
  GUIDE_CATEGORIES,
  type Guide,
  type GuideCategory,
  type GuideViewSource,
} from "@/lib/db/guides";

export { GUIDE_CATEGORIES };
export type { Guide, GuideCategory, GuideViewSource };

/**
 * Category order first, then the guide's own order within the category, then
 * the title, so two guides set to the same order never swap between renders.
 */
export function sortGuides(guides: Guide[]): Guide[] {
  return [...guides].sort((a, b) => {
    const byCategory =
      GUIDE_CATEGORIES.indexOf(a.category) - GUIDE_CATEGORIES.indexOf(b.category);
    if (byCategory !== 0) return byCategory;
    if (a.order !== b.order) return a.order - b.order;
    return a.title.localeCompare(b.title);
  });
}

export type GuideGroup = { category: GuideCategory; guides: Guide[] };

/** Categories with no guides are dropped, so the list never shows an empty heading. */
export function groupGuidesByCategory(guides: Guide[]): GuideGroup[] {
  const sorted = sortGuides(guides);
  return GUIDE_CATEGORIES.flatMap((category) => {
    const inCategory = sorted.filter((guide) => guide.category === category);
    return inCategory.length > 0 ? [{ category, guides: inCategory }] : [];
  });
}

/** The Help centre search runs here, on the loaded guides, not in the database. */
export function searchGuides(guides: Guide[], rawQuery: string): Guide[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return sortGuides(guides);
  return sortGuides(
    guides.filter((guide) =>
      [guide.title, guide.excerpt, guide.body].some((field) =>
        field.toLowerCase().includes(query),
      ),
    ),
  );
}

/** Up to three guides for the category a client picked in the New ticket form. */
export function guidesForCategory(
  guides: Guide[],
  category: GuideCategory,
  limit = 3,
): Guide[] {
  return sortGuides(guides.filter((guide) => guide.category === category)).slice(0, limit);
}

/** The id the Help centre list puts on each category section, linked from the guide breadcrumb. */
export function guideCategoryAnchor(category: GuideCategory): string {
  return `guide-${category.toLowerCase()}`;
}

/**
 * The Help centre list marks its own links, the New ticket form passes
 * `ticket_form`, and any other way in is a direct visit.
 */
export function guideViewSource(from: string | null | undefined): GuideViewSource {
  if (from === "ticket_form") return "ticket_form";
  if (from === "help_centre") return "help_centre";
  return "direct";
}
