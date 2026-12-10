import { Badge } from "@/components/ui/Badge";

/**
 * A contact's tags under the fact rows. Kept separate from `FactList` because
 * a fact is one value and tags are a wrapping set, and empty tags render the
 * rule and spacing for nothing.
 */
export function TagList({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-hairline pt-3">
      {tags.map((tag) => (
        <Badge key={tag}>{tag}</Badge>
      ))}
    </div>
  );
}
