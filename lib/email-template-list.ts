import {
  EMAIL_TEMPLATE_KINDS,
  EMAIL_TEMPLATE_KIND_LABELS,
  type EmailTemplateKind,
  type EmailTemplateRecord,
} from "@/lib/email-templates";
import { formatRelative } from "@/lib/utils/format";

export const EMAIL_TEMPLATE_EMPTY = {
  none: "No templates yet. Start from a sample or press New template.",
  search: "No templates match that search.",
  kind: "No templates of this kind yet.",
} as const;

export function emailTemplateKindOptions(
  templates: Array<Pick<EmailTemplateRecord, "kind">>,
): Array<{ value: EmailTemplateKind; label: string }> {
  const present = new Set(templates.map((template) => template.kind));
  return EMAIL_TEMPLATE_KINDS.filter((kind) => present.has(kind)).map((kind) => ({
    value: kind,
    label: EMAIL_TEMPLATE_KIND_LABELS[kind],
  }));
}

export function filterEmailTemplates<T extends Pick<EmailTemplateRecord, "name" | "kind" | "subject">>(
  templates: T[],
  filters: { query?: string; kind?: string },
): T[] {
  const query = filters.query?.trim().toLowerCase() ?? "";
  const kind = EMAIL_TEMPLATE_KINDS.includes(filters.kind as EmailTemplateKind)
    ? filters.kind
    : "";
  return templates.filter((template) => {
    if (kind && template.kind !== kind) return false;
    if (!query) return true;
    return (
      template.name.toLowerCase().includes(query) ||
      template.subject.toLowerCase().includes(query)
    );
  });
}

export function emailTemplateEmptyLine({
  total,
  query,
  kind,
}: {
  total: number;
  query?: string;
  kind?: string;
}): string {
  if (total === 0) return EMAIL_TEMPLATE_EMPTY.none;
  if (query?.trim()) return EMAIL_TEMPLATE_EMPTY.search;
  if (kind) return EMAIL_TEMPLATE_EMPTY.kind;
  return EMAIL_TEMPLATE_EMPTY.none;
}

export function emailTemplateEditedLabel(updatedAt: string): string {
  const relative = formatRelative(updatedAt);
  return relative === "Just now" ? "Edited just now" : `Edited ${relative}`;
}
