import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  csvHeaderName,
  exportZipFilename,
  rowsToCsv,
  zipChunks,
} from "../lib/export-csv.ts";
import { exportKinds, businessCurrency } from "../lib/export-kinds.ts";
import { parseCsv } from "../lib/utils/csv.ts";

async function zipBytes(entries, now = new Date("2026-12-28T10:00:00Z")) {
  const parts = [];
  for await (const bytes of zipChunks(entries, now)) parts.push(bytes);
  return Buffer.concat(parts.map((part) => Buffer.from(part)));
}

test("the CSV header uses plain names and the business currency on money", () => {
  assert.equal(csvHeaderName("total_cents", "USD"), "Total (USD)");
  assert.equal(csvHeaderName("paid_cents", "EUR"), "Paid (EUR)");
  assert.equal(csvHeaderName("spent_on", "USD"), "Spent on");
  const csv = rowsToCsv(
    [
      { id: "abc", number: "INV-100", total_cents: 1234, currency: "USD", contact_id: "c1" },
    ],
    "USD",
  );
  assert.equal(csv.charCodeAt(0), 0xfeff, "the file starts with a UTF-8 byte order mark");
  const rows = parseCsv(csv.slice(1));
  assert.deepEqual(rows[0], ["Number", "Total (USD)", "Currency"]);
  assert.deepEqual(rows[1], ["INV-100", "12.34", "USD"]);
  assert.equal(rows.length, 2);
});

test("commas and quotes inside a value stay in one cell", () => {
  const csv = rowsToCsv([{ name: 'Doe, "Jo"', note: "Line one\nLine two" }], "USD");
  const rows = parseCsv(csv.slice(1));
  assert.deepEqual(rows[0], ["Name", "Note"]);
  assert.deepEqual(rows[1], ['Doe, "Jo"', "Line one\nLine two"]);
});

test("the zip holds one named CSV per kind and ends with its directory", async () => {
  const encoder = new TextEncoder();
  const bytes = await zipBytes([
    { name: "clients.csv", bytes: encoder.encode("Name\r\nAna\r\n") },
    { name: "tracked_time.csv", bytes: encoder.encode("Minutes\r\n60\r\n") },
  ]);
  assert.equal(bytes.readUInt32LE(0), 0x04034b50, "the first local header");
  const text = bytes.toString("latin1");
  assert.ok(text.includes("clients.csv"));
  assert.ok(text.includes("tracked_time.csv"));
  assert.equal(text.includes("PKS"), false);
  assert.equal(bytes.readUInt32LE(bytes.length - 22), 0x06054b50, "the end record");
  assert.equal(bytes.readUInt16LE(bytes.length - 14), 2, "two entries in the directory");
  assert.equal(exportZipFilename("ana-cruz", "2026-12-28"), "my-business-ana-cruz-2026-12-28.zip");
});

test("the JSON stream splits into kinds, one part at a time", async () => {
  const chunks = (async function* () {
    yield '{"exported_at":"2026-12-28","business":{"currency_code":"USD"}}';
    yield ',"contacts":[{"id":"a","name":"Ana"},{"id":"b","name":"Ben"}]';
    yield ',"time_entries":[{"id":"t","minutes":60}],"expenses":[]';
  })();
  const parts = [];
  for await (const part of exportKinds(chunks)) parts.push(part);
  assert.deepEqual(
    parts.map((part) => part.name),
    ["contacts", "time_entries", "expenses"],
  );
  assert.equal(parts[0].rows.length, 2);
  assert.equal(parts[1].rows[0].minutes, 60);
  assert.equal(businessCurrency('{"business":{"currency_code":"eur"}}'), "EUR");
});

test("both formats carry tracked time and expenses, and the card offers the choice", () => {
  const reader = readFileSync("lib/db/tenant-data-export.ts", "utf8");
  assert.equal(reader.split('yield `,"time_entries":[`').length - 1, 1);
  assert.equal(reader.split('yield `,"expenses":[`').length - 1, 1);
  assert.ok(reader.includes('from("expenses")'));
  assert.ok(reader.includes('from("time_entries")'));
  assert.ok(reader.includes('pagedRows(pageSize'));

  const zip = readFileSync("lib/db/export-zip.ts", "utf8");
  assert.ok(zip.includes("tenantDataExportChunks"));
  assert.ok(zip.includes("exportKinds"));
  assert.ok(zip.includes("zipChunks"));

  const route = readFileSync("app/(client)/settings/data/export/route.ts", "utf8");
  assert.ok(route.includes('searchParams.get("format") === "zip"'));
  assert.ok(route.includes('"content-type": "application/zip"'));
  assert.ok(route.includes("exportZipFilename(tenant.slug, date)"));
  assert.ok(route.includes("tenantDataExportChunks(supabase, tenant.id)"));

  const card = readFileSync("components/client/settings/DataExportCard.tsx", "utf8");
  assert.ok(card.includes('useState<DataExportFormat>("zip")'));
  assert.ok(card.includes("DATA_EXPORT_COPY.formatZip"));
  assert.ok(card.includes("DATA_EXPORT_COPY.formatJson"));
  assert.ok(card.includes("min-h-11"));
  assert.ok(card.includes("DATA_EXPORT_COPY.failed"));
});
