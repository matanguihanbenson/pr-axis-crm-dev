"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import {
  EMAIL_COLOR_SETTINGS,
  EMAIL_DESIGN_COPY,
  EMAIL_DESIGN_SWATCHES,
  EMAIL_FONTS,
  EMAIL_WIDTHS,
  emailTextTooClose,
  isEmailHexColor,
  type EmailColorSettingKey,
  type EmailTemplateDraft,
} from "@/lib/email-templates";
import { cn } from "@/lib/utils/cn";

const FONT_OPTIONS = EMAIL_FONTS.map((font) => ({ value: font.id, label: font.label }));
const WIDTH_OPTIONS = EMAIL_WIDTHS.map((width) => ({ value: width.id, label: width.label }));

function ColorSetting({
  field,
  label,
  value,
  error,
  onChange,
}: {
  field: EmailColorSettingKey;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const swatches = EMAIL_DESIGN_SWATCHES[field];
  const pickerValue = isEmailHexColor(value) ? value.trim() : "#000000";
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-end gap-2">
        <Input
          label={label}
          value={value}
          maxLength={7}
          error={error}
          className="min-w-0 flex-1"
          onChange={(event) => onChange(event.target.value)}
        />
        <input
          type="color"
          aria-label={`${label} picker`}
          value={pickerValue}
          onChange={(event) => onChange(event.target.value)}
          className="size-11 shrink-0 cursor-pointer rounded-control border border-hairline bg-surface p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${label} ready colours`}>
        {swatches.map((swatch) => {
          const selected = value.trim().toLowerCase() === swatch.value.toLowerCase();
          return (
            <button
              key={`${field}-${swatch.value}`}
              type="button"
              aria-pressed={selected}
              aria-label={`${swatch.label} for ${label}`}
              title={`${swatch.label} ${swatch.value}`}
              onClick={() => onChange(swatch.value)}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-control border px-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                selected
                  ? "border-accent text-ink"
                  : "border-hairline text-muted hover:bg-raised hover:text-ink",
              )}
            >
              <span
                aria-hidden
                className="size-4 shrink-0 rounded-control border border-hairline"
                style={{ backgroundColor: swatch.value }}
              />
              <span>{swatch.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DesignPanel({
  draft,
  fields,
  onChange,
  onReset,
}: {
  draft: EmailTemplateDraft;
  fields: Record<string, string>;
  onChange: (patch: Partial<EmailTemplateDraft>) => void;
  onReset: () => void;
}) {
  const lowContrast = emailTextTooClose(draft.textColor, draft.contentBackground);
  return (
    <section
      aria-label={EMAIL_DESIGN_COPY.title}
      className="min-w-0 space-y-3 rounded-control border border-hairline p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink">{EMAIL_DESIGN_COPY.title}</h3>
          <p className="mt-0.5 text-xs text-muted">{EMAIL_DESIGN_COPY.description}</p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          icon={<RotateCcw className="size-4" aria-hidden />}
          onClick={onReset}
          className="min-h-11"
        >
          {EMAIL_DESIGN_COPY.reset}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {EMAIL_COLOR_SETTINGS.map((setting) => (
          <ColorSetting
            key={setting.key}
            field={setting.key}
            label={setting.label}
            value={draft[setting.key]}
            error={fields[setting.key]}
            onChange={(value) => onChange({ [setting.key]: value })}
          />
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="Font"
          value={draft.font}
          options={FONT_OPTIONS}
          onChange={(value) => onChange({ font: value as EmailTemplateDraft["font"] })}
        />
        <Select
          label="Width"
          value={draft.width}
          options={WIDTH_OPTIONS}
          onChange={(value) => onChange({ width: value as EmailTemplateDraft["width"] })}
        />
      </div>

      {lowContrast ? (
        <p role="status" className="text-sm text-warn">
          {EMAIL_DESIGN_COPY.lowContrast}
        </p>
      ) : null}
    </section>
  );
}
