"use client";

import { Input, Select } from "@/components/ui/Input";
import { FIELDS_EMPTY, moneyWords, type FieldWithValue } from "@/lib/fields-words";

/** One set of inputs for a record's own fields, shared by every form that carries them. */
export function FieldInputs({
  fields,
  values,
  onChange,
  currency,
  namePrefix,
}: {
  fields: FieldWithValue[];
  values: Record<string, string>;
  onChange: (fieldId: string, value: string) => void;
  currency: string | null;
  namePrefix?: string;
}) {
  if (fields.length === 0) return null;

  return (
    <fieldset className="space-y-4 rounded-control border border-hairline p-4">
      <legend className="px-1 text-sm font-medium text-ink">Your fields</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((field) => {
          const name = namePrefix ? `${namePrefix}${field.id}` : undefined;
          const current = values[field.id] ?? "";
          const hint = field.is_required ? "Required" : undefined;
          if (field.type === "money") {
            const cents = Math.round(Number(current) * 100);
            const moneyHint =
              current.trim() !== "" && Number.isFinite(cents) ? moneyWords(cents, currency) : hint;
            return (
              <Input
                key={field.id}
                label={field.label}
                name={name}
                value={current}
                onChange={(event) => onChange(field.id, event.target.value)}
                hint={moneyHint}
                inputMode="decimal"
              />
            );
          }
          if (field.type === "date") {
            return (
              <label key={field.id} className="space-y-1.5 text-sm text-ink">
                <span className="block font-medium">{field.label}</span>
                <input
                  type="date"
                  name={name}
                  value={current}
                  onChange={(event) => onChange(field.id, event.target.value)}
                  className="min-h-11 w-full rounded-control border border-hairline bg-surface px-3 text-sm text-ink"
                />
                {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
              </label>
            );
          }
          if (field.type === "number") {
            return (
              <Input
                key={field.id}
                label={field.label}
                name={name}
                inputMode="decimal"
                value={current}
                onChange={(event) => onChange(field.id, event.target.value)}
                hint={hint}
              />
            );
          }
          if (field.type === "yesno" || field.type === "choice") {
            const options =
              field.type === "yesno"
                ? [
                    { value: "", label: FIELDS_EMPTY.emptyValue },
                    { value: "yes", label: "Yes" },
                    { value: "no", label: "No" },
                  ]
                : [
                    { value: "", label: FIELDS_EMPTY.emptyValue },
                    ...field.choices.map((choice) => ({ value: choice, label: choice })),
                  ];
            return (
              <Select
                key={field.id}
                label={field.label}
                name={name}
                options={options}
                value={current}
                onChange={(value) => onChange(field.id, value)}
              />
            );
          }
          return (
            <Input
              key={field.id}
              label={field.label}
              name={name}
              value={current}
              onChange={(event) => onChange(field.id, event.target.value)}
              maxLength={2000}
              hint={hint}
            />
          );
        })}
      </div>
    </fieldset>
  );
}
