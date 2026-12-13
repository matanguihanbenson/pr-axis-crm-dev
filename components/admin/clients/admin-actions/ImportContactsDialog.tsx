"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Upload } from "lucide-react";
import { importContacts, previewContactImport } from "@/app/(admin)/admin/clients/actions";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import {
  IMPORT_ROW_LIMIT,
  importSummary,
  type ImportField,
  type ImportMapping,
  type ImportReport,
} from "@/lib/contact-import";
import { parseCsv, toCsv } from "@/lib/utils/csv";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

const MAX_BYTES = 2 * 1024 * 1024;

const FIELDS: Array<{ value: ImportField | "skip"; label: string }> = [
  { value: "name", label: "Name" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "notes", label: "Notes" },
  { value: "skip", label: "Do not import" },
];

function guessField(header: string): ImportField | "skip" {
  const key = header.trim().toLowerCase();
  if (key.includes("name")) return "name";
  if (key.includes("email") || key === "e-mail") return "email";
  if (key.includes("phone") || key.includes("mobile") || key.includes("tel")) return "phone";
  if (key.includes("note") || key.includes("comment")) return "notes";
  return "skip";
}

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Four steps: upload, map, preview, import (§4.4.1). */
export function ImportContactsDialog({
  tenantId,
  open,
  onClose,
}: {
  tenantId: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [report, setReport] = useState<ImportReport | null>(null);
  const [imported, setImported] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function reset() {
    setStep(1);
    setFileName("");
    setHeaders([]);
    setRows([]);
    setMapping({});
    setReport(null);
    setImported(null);
    setError(null);
  }

  function close() {
    reset();
    onClose();
  }

  async function readFile(file: File) {
    setError(null);
    if (file.size > MAX_BYTES) {
      setError("The file is over 2 MB. Split it and import it in parts.");
      return;
    }

    const parsed = parseCsv(await file.text());
    if (parsed.length < 2) {
      setError("The file has no contact rows under its heading.");
      return;
    }

    const seen = new Map<string, number>();
    const unique = (parsed[0] ?? []).map((header, index) => {
      const trimmed = header.trim() || `Column ${index + 1}`;
      const count = (seen.get(trimmed) ?? 0) + 1;
      seen.set(trimmed, count);
      return count === 1 ? trimmed : `${trimmed} (${count})`;
    });

    setFileName(file.name);
    setHeaders(unique);
    setRows(parsed.slice(1));
    setMapping(Object.fromEntries(unique.map((header) => [header, guessField(header)])));
    setStep(2);
  }

  function preview() {
    startTransition(async () => {
      setError(null);
      const result = await previewContactImport({ tenantId, headers, rows, mapping });
      if (result.error || !result.report) {
        setError(result.error ?? "The file could not be checked.");
        if (result.error) toast.show(toastFailed("check the file", result.error));
        return;
      }
      setReport(result.report);
      setStep(3);
    });
  }

  function run() {
    startTransition(async () => {
      setError(null);
      const result = await importContacts({ tenantId, headers, rows, mapping });
      if (result.error || !result.report) {
        setError(result.error ?? "The contacts were not imported.");
        if (result.error) toast.show(toastFailed("import the contacts", result.error));
        return;
      }
      setReport(result.report);
      setImported(result.report.ready);
      setStep(4);
      toast.show(
        TOAST_COPY.contactsImported(result.report.ready, result.report.skipped.length),
      );
      router.refresh();
    });
  }

  function downloadSkipped() {
    if (!report) return;
    download(
      `skipped-rows-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv([
        ["Row", "Name", "Reason"],
        ...report.skipped.map((row) => [row.row, row.name, row.reason]),
      ]),
      "text/csv;charset=utf-8",
    );
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Import contacts"
      description="Step 1 uploads a CSV, step 2 maps the columns, step 3 previews, step 4 imports."
      width="38.75rem"
      footer={
        step === 2 ? (
          <>
            <Button variant="ghost" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button
              variant="primary"
              disabled={pending || !Object.values(mapping).includes("name")}
              onClick={preview}
            >
              {pending ? "Checking" : "Preview"}
            </Button>
          </>
        ) : step === 3 && report ? (
          <>
            <Button variant="ghost" onClick={() => setStep(2)} disabled={pending}>
              Back
            </Button>
            <Button variant="primary" onClick={run} disabled={pending || report.ready === 0}>
              {pending ? "Importing" : `Import ${report.ready} contacts`}
            </Button>
          </>
        ) : step === 4 ? (
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        ) : null
      }
    >
      {error ? (
        <p role="alert" className="mb-3 text-xs text-danger">
          {error}
        </p>
      ) : null}

      {step === 1 ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              icon={<Download className="size-4" aria-hidden />}
              onClick={() =>
                download(
                  "pr-axis-contact-template.csv",
                  toCsv([["name", "email", "phone", "notes"]]),
                  "text/csv;charset=utf-8",
                )
              }
            >
              Download template
            </Button>
          </div>
          <label className="block space-y-1">
            <span className="text-sm font-semibold text-ink">CSV file</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="block w-full text-sm text-muted file:mr-3 file:rounded-control file:border file:border-hairline file:bg-raised file:px-3 file:py-1.5 file:text-sm file:text-ink"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void readFile(file);
              }}
            />
            <span className="block text-xs text-muted">
              One heading row, then up to {IMPORT_ROW_LIMIT} contacts. 2 MB maximum.
            </span>
          </label>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="space-y-3">
          <p className="text-xs text-muted">
            {fileName}: {rows.length} rows, {headers.length} columns. Name is required.
          </p>
          <div className="space-y-2">
            {headers.map((header) => (
              <div key={header} className="grid gap-2 sm:grid-cols-2 sm:items-end">
                <p className="text-sm text-ink">{header}</p>
                <Select
                  label="Maps to"
                  value={mapping[header] ?? "skip"}
                  onChange={(value) =>
                    setMapping((current) => ({
                      ...current,
                      [header]: value as ImportMapping[string],
                    }))
                  }
                  options={FIELDS.map((field) => ({ value: field.value, label: field.label }))}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {step === 3 && report ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3 text-sm text-ink">
            <span>{report.total} rows</span>
            <span>{report.ready} will be imported</span>
            <span>{report.skipped.length} will be skipped</span>
          </div>

          {report.sample.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="text-left text-muted">
                    <th className="border-b border-hairline px-2 py-1">Name</th>
                    <th className="border-b border-hairline px-2 py-1">Email</th>
                    <th className="border-b border-hairline px-2 py-1">Phone</th>
                    <th className="border-b border-hairline px-2 py-1">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {report.sample.map((row, index) => (
                    <tr key={`${row.name}-${index}`}>
                      <td className="border-b border-hairline px-2 py-1">{row.name}</td>
                      <td className="border-b border-hairline px-2 py-1">{row.email ?? ""}</td>
                      <td className="border-b border-hairline px-2 py-1">{row.phone ?? ""}</td>
                      <td className="border-b border-hairline px-2 py-1">{row.notes ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {report.skipped.length > 0 ? (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-ink">Skipped rows</p>
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-muted">
                {report.skipped.map((row) => (
                  <li key={`${row.row}-${row.reason}`}>
                    Row {row.row}: {row.name || "No name"}, {row.reason.toLowerCase()}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

        </div>
      ) : null}

      {step === 4 && report ? (
        <div className="space-y-3">
          <p className="text-sm text-ink">
            {importSummary(imported ?? 0, report.skipped)}
          </p>
          {report.skipped.length > 0 ? (
            <>
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-muted">
                {report.skipped.map((row) => (
                  <li key={`${row.row}-${row.reason}`}>
                    Row {row.row}: {row.name || "No name"}, {row.reason.toLowerCase()}
                  </li>
                ))}
              </ul>
              <Button
                variant="secondary"
                icon={<Upload className="size-4" aria-hidden />}
                onClick={downloadSkipped}
              >
                Download skipped rows
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
