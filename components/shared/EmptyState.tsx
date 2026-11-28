import type { ReactNode } from "react";
import { EmptyState as AstryxEmptyState } from "@astryxdesign/core/EmptyState";
import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Glyph,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <AstryxEmptyState
      icon={<Glyph className="size-6" />}
      title={title}
      description={description}
      actions={action}
      headingLevel={3}
    />
  );
}
