"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/shared/useToast";
import { FIELD_TYPES, fieldRoomSentence, typeLabel, type FieldType } from "@/lib/fields-words";
import {
  importPeopleAction,
  previewImportAction,
  readColumnsAction,
  type ColumnGuess,
  type ImportExistingField,
  type ImportResult,
  type PreviewRow,
} from "@/app/(client)/contacts/import/actions";

type Field = "name" | "phone" | "email" | "company" | "tags";

const FIELDS: Array<{ key: Field; label: string; required: boolean }> = [
  { key: "name", label: "Name", required: true },
  { key: "phone", label: "Phone", required: false },
  { key: "email", label: "Email", required: false },
  { key: "company", label: "Company", required: false },
  { key: "tags", label: "Tags", required: false },
];

const NOT_IN_FILE = "Not in this file";

type ChoiceMode = "skip" | "new" | "existing";
type ColumnChoice = {
  mode: ChoiceMode;
  label: string;
  type: FieldType;
  choices: string;
  fieldId: string;
};

/**
 * One screen: read the columns, choose what each one holds, look at the first
 * five rows, then save. Nothing is written before Import, and the plan is read
 * again on the server when Import is pressed.
 */
export function ImportPeople() {
  const router = useRouter();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [headers, setHeaders] = useState<string[] | null>(null);
  const [found, setFound] = useState(0);
  const [map, setMap] = useState<Record<Field, string>>({
    name: "",
    phone: "",
    email: "",
    company: "",
    tags: "",
  });
  const [guesses, setGuesses] = useState<ColumnGuess[]>([]);
  const [existingFields, setExistingFields] = useState<ImportExistingField[]>([]);
  const [room, setRoom] = useState(0);
  const [columnChoices, setColumnChoices] = useState<Record<number, ColumnChoice>>({});
  const [preview, setPreview] = useState<{
    rows: PreviewRow[];
    newPeople: number;
    duplicates: number;
    missingNames: number;
    roomSentence: string | null;
    fieldRefused: string[];
  } | null>(null);
  const [outcome, setOutcome] = useState<Extract<ImportResult, { error: null }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"read" | "preview" | "import" | null>(null);

  function columnMap() {
    return {
      name: map.name === "" ? -1 : Number(map.name),
      phone: map.phone === "" ? -1 : Number(map.phone),
      email: map.email === "" ? -1 : Number(map.email),
      company: map.company === "" ? -1 : Number(map.company),
      tags: map.tags === "" ? -1 : Number(map.tags),
    };
  }

  function usedColumns() {
    return new Set(
      Object.values(map)
        .filter((value) => value !== "")
        .map(Number),
    );
  }

  function extraColumns() {
    return (headers ?? []).map((_, index) => index).filter((index) => !usedColumns().has(index));
  }

  function defaultChoice(column: number): ColumnChoice {
    const guess = guesses[column] ?? { type: "text" as FieldType, choices: [] };
    return {
      mode: "skip",
      label: headers?.[column] ?? `Column ${column + 1}`,
      type: guess.type,
      choices: guess.choices.join("\n"),
      fieldId: existingFields[0]?.id ?? "",
    };
  }

  function choiceOf(column: number): ColumnChoice {
    return columnChoices[column] ?? defaultChoice(column);
  }

  function updateChoice(column: number, patch: Partial<ColumnChoice>) {
    setColumnChoices((current) => ({ ...current, [column]: { ...defaultChoice(column), ...current[column], ...patch } }));
    setPreview(null);
  }

  function fieldChoices() {
    return extraColumns().map((column) => {
      const choice = choiceOf(column);
      if (choice.mode === "skip") return { column, mode: "skip" as const };
      if (choice.mode === "new") {
        return {
          column,
          mode: "new" as const,
          label: choice.label,
          type: choice.type,
          choices: choice.type === "choice" ? choice.choices.split("\n") : [],
        };
      }
      return { column, mode: "existing" as const, fieldId: choice.fieldId };
    });
  }

  function restart() {
    setHeaders(null);
    setPreview(null);
    setOutcome(null);
    setFound(0);
    setGuesses([]);
    setExistingFields([]);
    setColumnChoices({});
  }

  async function chooseFile(file: File) {
    setError(null);
    restart();
    const body = await file.text();
    setText(body);
  }

  async function readColumns() {
    setError(null);
    setPreview(null);
    setOutcome(null);
    if (!text.trim()) {
      setError("Choose a file or paste the list first.");
      return;
    }
    setPending("read");
    try {
      const result = await readColumnsAction(text);
      if (result.error !== null || !result.headers) {
        setError(result.error);
        setHeaders(null);
        return;
      }
      setHeaders(result.headers);
      setFound(result.found ?? 0);
      setGuesses(result.guesses ?? []);
      setExistingFields(result.fields ?? []);
      setRoom(result.room ?? 0);
      const next: Record<number, ColumnChoice> = {};
      result.headers.forEach((header, index) => {
        const guess = result.guesses[index] ?? { type: "text" as FieldType, choices: [] };
        next[index] = {
          mode: "skip",
          label: header,
          type: guess.type,
          choices: guess.choices.join("\n"),
          fieldId: result.fields[0]?.id ?? "",
        };
      });
      setColumnChoices(next);
    } finally {
      setPending(null);
    }
  }

  async function previewRows() {
    setError(null);
    setOutcome(null);
    setPending("preview");
    try {
      const result = await previewImportAction(text, columnMap(), fieldChoices());
      if (result.error !== null) {
        setError(result.error);
        setPreview(null);
        return;
      }
      setPreview({
        rows: result.rows,
        newPeople: result.newPeople,
        duplicates: result.duplicates,
        missingNames: result.missingNames,
        roomSentence: result.roomSentence,
        fieldRefused: result.fieldRefused,
      });
    } finally {
      setPending(null);
    }
  }

  async function runImport() {
    setError(null);
    setPending("import");
    try {
      const result = await importPeopleAction(text, columnMap(), fieldChoices());
      if (result.error !== null) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      setOutcome(result);
      setPreview(null);
      toast.success("People imported", result.sentence);
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  const options = (headers ?? []).map((label, index) => ({ value: String(index), label }));
  const notInFile = { value: "", label: NOT_IN_FILE };
  const extras = extraColumns();
  const neededFields = extras.filter((column) => choiceOf(column).mode === "new").length;
  const roomSentence = neededFields > room ? fieldRoomSentence(neededFields, room) : null;
  const existingOptions = existingFields.map((field) => ({
    value: field.id,
    label: `${field.label} (${typeLabel(field.type)})`,
  }));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="The file" />
        <CardBody className="space-y-3 border-t border-hairline">
          <div className="space-y-1.5">
            <label htmlFor="import-file" className="text-sm font-medium text-ink">
              Choose a comma-separated file
            </label>
            <input
              ref={fileRef}
              id="import-file"
              type="file"
              accept=".csv,text/csv,text/plain"
              className="block w-full text-sm text-muted file:mr-3 file:min-h-11 file:rounded-control file:border file:border-hairline file:bg-raised file:px-3 file:text-sm file:text-ink"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void chooseFile(file);
              }}
            />
          </div>
          <Textarea
            label="Or paste the list"
            hint="The first row holds the column names, such as Name, Phone, Email."
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              restart();
            }}
            rows={6}
            maxLength={2_000_000}
          />
          <Button variant="secondary" onClick={readColumns} disabled={pending !== null}>
            {pending === "read" ? "Reading" : "Read columns"}
          </Button>
        </CardBody>
      </Card>

      {headers ? (
        <Card>
          <CardHeader title="The columns" />
          <CardBody className="space-y-3 border-t border-hairline">
            <p className="text-sm text-muted">
              {found === 1 ? "1 row" : `${found} rows`} under the column names. Pick what each column holds.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {FIELDS.map((field) => (
                <Select
                  key={field.key}
                  label={field.required ? `${field.label} (required)` : field.label}
                  options={field.required ? options : [notInFile, ...options]}
                  value={map[field.key]}
                  onChange={(value) => {
                    setMap((current) => ({ ...current, [field.key]: value }));
                    setPreview(null);
                  }}
                />
              ))}
            </div>

            {extras.length ? (
              <div className="space-y-3 border-t border-hairline pt-3">
                <div>
                  <h2 className="text-sm font-medium text-ink">Other columns</h2>
                  <p className="text-xs text-muted">
                    A column that is not one of the built-in facts can become your own field on each person, or be skipped.
                  </p>
                </div>
                {extras.map((column) => {
                  const choice = choiceOf(column);
                  const header = headers[column] ?? `Column ${column + 1}`;
                  const guess = guesses[column];
                  return (
                    <div key={column} className="space-y-2 rounded-control border border-hairline p-3">
                      <p className="text-sm font-medium text-ink">{header}</p>
                      <Select
                        label="What to do with this column"
                        options={[
                          { value: "skip", label: "Skip this column" },
                          { value: "new", label: "Add as a new field" },
                          { value: "existing", label: "Use an existing field" },
                        ]}
                        value={choice.mode}
                        onChange={(value) => updateChoice(column, { mode: value as ChoiceMode })}
                      />
                      {choice.mode === "new" ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Input
                            label="Field name"
                            value={choice.label}
                            onChange={(event) => updateChoice(column, { label: event.target.value })}
                            maxLength={60}
                          />
                          <Select
                            label="Type"
                            options={FIELD_TYPES.map((entry) => ({ value: entry.value, label: entry.label }))}
                            value={choice.type}
                            onChange={(value) => updateChoice(column, { type: value as FieldType })}
                          />
                          {guess ? (
                            <p className="text-xs text-muted sm:col-span-2">
                              Guessed from the first rows as {typeLabel(guess.type)}. Change it if it is wrong.
                            </p>
                          ) : null}
                          {choice.type === "choice" ? (
                            <div className="sm:col-span-2">
                              <Textarea
                                label="Choices"
                                hint="One choice on each line, up to 20."
                                value={choice.choices}
                                onChange={(event) => updateChoice(column, { choices: event.target.value })}
                                rows={4}
                              />
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      {choice.mode === "existing" ? (
                        existingOptions.length ? (
                          <Select
                            label="Field"
                            options={existingOptions}
                            value={choice.fieldId}
                            onChange={(value) => updateChoice(column, { fieldId: value })}
                          />
                        ) : (
                          <p className="text-sm text-muted">
                            No field yet. Add one in Settings, or add this column as a new field.
                          </p>
                        )
                      ) : null}
                    </div>
                  );
                })}
                {roomSentence ? (
                  <p role="status" className="text-sm text-danger">
                    {roomSentence}
                  </p>
                ) : null}
              </div>
            ) : null}

            <Button variant="primary" onClick={previewRows} disabled={pending !== null}>
              {pending === "preview" ? "Reading rows" : "See the first five rows"}
            </Button>
          </CardBody>
        </Card>
      ) : null}

      {preview ? (
        <Card>
          <CardHeader title="Before you import" />
          <CardBody className="space-y-3 border-t border-hairline">
            <p className="text-sm text-ink">
              {preview.newPeople === 1 ? "1 new person" : `${preview.newPeople} new people`}, {preview.duplicates}{" "}
              {preview.duplicates === 1 ? "already on your list" : "already on your list"},{" "}
              {preview.missingNames} without a name.
            </p>
            {preview.roomSentence ? (
              <p role="alert" className="text-sm text-danger">
                {preview.roomSentence}
              </p>
            ) : null}
            {preview.fieldRefused.length ? (
              <div className="space-y-1">
                <p className="text-sm text-ink">Columns that will not be imported:</p>
                <ul className="space-y-1 text-sm text-muted">
                  {preview.fieldRefused.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Name</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Phone</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Email</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Company</th>
                    <th scope="col" className="py-2 font-medium">Row</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {preview.rows.map((row) => (
                    <tr key={row.line}>
                      <td className="py-2 pr-3 text-ink">{row.name || "No name"}</td>
                      <td className="py-2 pr-3 text-muted">{row.phone ?? "None"}</td>
                      <td className="py-2 pr-3 text-muted">{row.email ?? "None"}</td>
                      <td className="py-2 pr-3 text-muted">{row.company ?? "None"}</td>
                      <td className="py-2">
                        {row.status === "new" ? (
                          <Badge tone="ok">New</Badge>
                        ) : row.status === "duplicate" ? (
                          <Badge tone="warn">Already on your list</Badge>
                        ) : (
                          <Badge tone="danger">No name</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={runImport} disabled={pending !== null}>
                {pending === "import" ? "Importing" : "Import"}
              </Button>
              <Button variant="ghost" onClick={previewRows} disabled={pending !== null}>
                Read the rows again
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {outcome ? (
        <Card>
          <CardHeader title="What happened" />
          <CardBody className="space-y-3 border-t border-hairline">
            <p className="text-sm font-medium text-ink">{outcome.sentence}</p>
            {outcome.skippedRows.length ? (
              <div className="space-y-1">
                <p className="text-sm text-ink">Skipped rows:</p>
                <ul className="space-y-1 text-sm text-muted">
                  {outcome.skippedRows.map((row) => (
                    <li key={row.line}>
                      Row {row.line}, {row.name || "no name"}:{" "}
                      {row.id ? (
                        <>
                          already on your list as{" "}
                          <Link href={`/contacts/${row.id}`} className="font-medium text-accent hover:underline">
                            {row.matchName}
                          </Link>
                          .
                        </>
                      ) : (
                        "already on your list."
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {outcome.failed.length ? (
              <div className="space-y-1">
                <p className="text-sm text-ink">Rows that were not saved:</p>
                <ul className="space-y-1 text-sm text-muted">
                  {outcome.failed.map((row) => (
                    <li key={row.line}>
                      Row {row.line}, {row.name || "no name"}: this row was not saved.
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <Button variant="secondary" href="/contacts">
              Go to Contacts
            </Button>
          </CardBody>
        </Card>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
