"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { SearchField } from "@/components/shared/SearchField";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import {
  EMAIL_TEMPLATE_KIND_LABELS,
  type EmailTemplateRecord,
} from "@/lib/email-templates";
import {
  emailTemplateEditedLabel,
  emailTemplateEmptyLine,
  emailTemplateKindOptions,
  filterEmailTemplates,
} from "@/lib/email-template-list";
import { listCountLine } from "@/lib/list-count";

export function TemplateList({
  templates,
  selectedId,
  onSelect,
  onCreate,
}: {
  templates: EmailTemplateRecord[];
  selectedId: string | null;
  onSelect: (template: EmailTemplateRecord) => void;
  onCreate: () => void;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const kindOptions = useMemo(() => emailTemplateKindOptions(templates), [templates]);
  const shown = useMemo(
    () => filterEmailTemplates(templates, { query, kind }),
    [templates, query, kind],
  );
  const countLine = listCountLine({
    shown: shown.length,
    total: templates.length,
    one: "template",
    many: "templates",
  });

  return (
    <Card>
      <CardHeader
        title="Your templates"
        description={countLine}
        action={
          <Button size="sm" icon={<Plus className="size-4" aria-hidden />} onClick={onCreate}>
            New template
          </Button>
        }
      />
      <CardBody className="border-t border-hairline p-0">
        {templates.length === 0 ? (
          <p className="p-4 text-sm text-muted">{emailTemplateEmptyLine({ total: 0 })}</p>
        ) : (
          <>
            <div className="space-y-3 border-b border-hairline p-3">
              <SearchField
                label="Search templates"
                showLabel
                value={query}
                onChange={setQuery}
                placeholder="Template name or subject"
                className="min-w-0"
              />
              {kindOptions.length > 1 ? (
                <Select
                  label="Template kind"
                  value={kind}
                  options={[
                    { value: "", label: "All kinds" },
                    ...kindOptions.map((option) => ({
                      value: option.value,
                      label: option.label,
                    })),
                  ]}
                  onChange={setKind}
                  className="min-w-0"
                />
              ) : null}
            </div>
            {shown.length === 0 ? (
              <p className="p-4 text-sm text-muted">{emailTemplateEmptyLine({ total: templates.length, query, kind })}</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {shown.map((template) => (
                  <li key={template.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(template)}
                      aria-current={selectedId === template.id ? "true" : undefined}
                      className={`touch-target flex min-h-11 w-full flex-col items-start gap-0.5 px-4 py-3 text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${
                        selectedId === template.id ? "bg-raised" : ""
                      }`}
                    >
                      <span className="w-full truncate text-sm font-semibold text-ink">
                        {template.name}
                      </span>
                      <span className="w-full truncate text-xs text-muted">
                        {template.subject.trim() || "No subject yet."}
                      </span>
                      <span className="text-xs text-muted">
                        {EMAIL_TEMPLATE_KIND_LABELS[template.kind]} · {emailTemplateEditedLabel(template.updatedAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
