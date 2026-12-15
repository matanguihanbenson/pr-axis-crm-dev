"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/shared/useToast";
import {
  FIELD_LIMIT,
  FIELD_RECORDS,
  FIELD_TYPES,
  FIELDS_EMPTY,
  fieldLimitSentence,
  fieldNoun,
  noFieldsSentence,
  typeLabel,
  type FieldDef,
  type FieldRecordType,
  type FieldType,
} from "@/lib/fields-words";
import { addFieldAction, retireFieldAction, restoreFieldAction } from "@/app/(client)/settings/fields/actions";
import { toastFailed } from "@/lib/toast";

type Fields = { active: FieldDef[]; retired: FieldDef[] };

/** One record type at a time, the owner's order, one press adds a field. */
export function FieldsEditor({
  fieldsByType,
}: {
  fieldsByType: Record<FieldRecordType, Fields>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [recordType, setRecordType] = useState<FieldRecordType>("person");
  const [label, setLabel] = useState("");
  const [type, setType] = useState<FieldType>("text");
  const [choices, setChoices] = useState("");
  const [required, setRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [retiring, setRetiring] = useState<FieldDef | null>(null);

  const fields = fieldsByType[recordType];
  const noun = fieldNoun(recordType);
  const full = fields.active.length >= FIELD_LIMIT;

  function chooseRecordType(next: FieldRecordType) {
    setRecordType(next);
    setError(null);
    setRetiring(null);
  }

  async function add() {
    setError(null);
    setPending(true);
    try {
      const result = await addFieldAction({
        label,
        type,
        choices: choices.split("\n"),
        isRequired: required,
        recordType,
      });
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success(
        "Field added",
        recordType === "person"
          ? `${label.trim()} is on every person's card.`
          : `${label.trim()} is on every ${noun}.`,
      );
      setLabel("");
      setType("text");
      setChoices("");
      setRequired(false);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function retire(field: FieldDef) {
    setRetiring(null);
    const result = await retireFieldAction(field.id);
    if (result.error) {
      toast.error("Not saved", result.error);
      return;
    }
    toast.success("Field set aside", `${field.label} rests for 30 days. You can restore it in that time.`);
    router.refresh();
  }

  async function restore(field: FieldDef) {
    const result = await restoreFieldAction(field.id);
    if (result.error) {
      toast.show(toastFailed("restore the field", result.error));
      return;
    }
    toast.success(
      "Field restored",
      recordType === "person"
        ? `${field.label} is back on every person's card.`
        : `${field.label} is back on every ${noun}.`,
    );
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Your fields"
          description={`Facts you track on a ${noun}. Everyone in your business sees every field.`}
          action={
            <p className="text-xs tabular-nums text-muted">
              {fields.active.length} of {FIELD_LIMIT} fields used.
            </p>
          }
        />
        <CardBody className="border-t border-hairline">
          {fields.active.length === 0 ? (
            <p className="text-sm text-muted">
              {recordType === "person" ? FIELDS_EMPTY.none : noFieldsSentence(recordType)}
            </p>
          ) : (
            <ul className="divide-y divide-hairline">
              {fields.active.map((field) => (
                <li key={field.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">
                      {field.label}
                      {field.is_required ? <span className="ml-2 text-xs text-muted">Required</span> : null}
                    </p>
                    <p className="text-xs text-muted">
                      {typeLabel(field.type)}
                      {field.type === "choice" ? ` · ${field.choices.join(", ")}` : ""}
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setRetiring(field)}>
                    Set aside
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Add a field" />
        <CardBody className="space-y-3 border-t border-hairline">
          <Select
            label="Field goes on"
            options={FIELD_RECORDS.map((entry) => ({ value: entry.value, label: entry.label }))}
            value={recordType}
            onChange={(value) => chooseRecordType(value as FieldRecordType)}
          />
          {full ? (
            <p className="text-sm text-muted">{fieldLimitSentence(recordType)}</p>
          ) : (
            <>
              <Input
                label="Field name"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                maxLength={60}
                hint="For example: Bike size, Serial number, How they found us."
              />
              <Select
                label="Type"
                options={FIELD_TYPES.map((entry) => ({ value: entry.value, label: entry.label }))}
                value={type}
                onChange={(value) => setType(value as FieldType)}
              />
              {type === "choice" ? (
                <Textarea
                  label="Choices"
                  hint="One choice on each line, up to 20."
                  value={choices}
                  onChange={(event) => setChoices(event.target.value)}
                  rows={4}
                />
              ) : null}
              <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={required}
                  onChange={(event) => setRequired(event.target.checked)}
                  className="size-4"
                />
                This field is required
              </label>
              <Button variant="primary" onClick={add} disabled={pending || !label.trim()}>
                {pending ? "Adding" : "Add a field"}
              </Button>
            </>
          )}
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <p className="text-xs text-muted">
            A custom field never holds health or identity data. Keep those in your own systems.
          </p>
        </CardBody>
      </Card>

      {fields.retired.length ? (
        <Card>
          <CardHeader title="Set aside" description="Values rest for 30 days. Restore the field in that time." />
          <CardBody className="border-t border-hairline">
            <ul className="divide-y divide-hairline">
              {fields.retired.map((field) => (
                <li key={field.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="text-sm font-medium text-ink">{field.label}</p>
                    <p className="text-xs text-muted">
                      {typeLabel(field.type)} · set aside{" "}
                      {field.retired_at ? new Date(field.retired_at).toLocaleDateString("en-GB") : ""}
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => restore(field)}>
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      {retiring ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-md">
            <CardHeader title={`Set aside ${retiring.label}?`} />
            <CardBody className="space-y-3 border-t border-hairline">
              <p className="text-sm text-ink">
                The field leaves every {recordType === "person" ? "person card" : noun}. Its values rest here for 30 days, then they are removed. You can
                restore the field in that time.
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setRetiring(null)}>
                  Keep the field
                </Button>
                <Button variant="primary" onClick={() => retire(retiring)}>
                  Set it aside
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
