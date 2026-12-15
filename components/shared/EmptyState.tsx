import type { ReactNode } from "react";
import { EmptyState as AstryxEmptyState } from "@astryxdesign/core/EmptyState";
import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Glyph,
  title,
  description,
  action,
  headingLevel = 3,
  compact = false,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  /** Tighter gaps and padding for small panels, cards and detail sections. */
  compact?: boolean;
  /**
   * The heading this state sits under. A card body under a card title uses 3;
   * a state that is its own section of the page uses 2, so the page never
   * jumps from `h1` to `h3`.
   */
  headingLevel?: 2 | 3;
}) {
  return (
    <AstryxEmptyState
      icon={<Glyph className="size-6" />}
      title={title}
      description={description}
      actions={action}
      headingLevel={headingLevel}
      isCompact={compact}
    />
  );
}
