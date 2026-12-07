/**
 * Route words a tenant slug cannot use. The manage link owns
 * `/booking/manage/[token]`, so a tenant slugged `manage` would shadow it.
 */
export const RESERVED_SLUGS: readonly string[] = ["manage"];

/** URL-safe slug for a business name: lowercase ASCII words, hyphen separated. */
export function toSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

  return RESERVED_SLUGS.includes(slug) ? `${slug}-2` : slug;
}
