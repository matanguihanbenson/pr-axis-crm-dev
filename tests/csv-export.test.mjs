import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CSV_BOM, escapeDownloadCsvCell, parseCsv, toDownloadCsv } from "../lib/utils/csv.ts";

/**
 * The client list CSV writer: UTF-8 byte order mark, plain headers, one row
 * per record, RFC 4180 quoting, and the spreadsheet formula guard. Also checks
 * that the client export route keeps its session, role and module gates.
 */

test("the download CSV starts with a byte order mark and plain headers", () => {
  const csv = toDownloadCsv(
    ["Name", "Email", "Phone"],
    [["Ana Reyes", "ana@example.com", "+15550001111"]],
  );
  assert.equal(csv.startsWith(CSV_BOM), true, "the file starts with the BOM");
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const rows = parseCsv(csv.slice(1));
  assert.deepEqual(rows[0], ["Name", "Email", "Phone"]);
  assert.deepEqual(rows[1], ["Ana Reyes", "ana@example.com", "'+15550001111"]);
  assert.equal(rows.length, 2, "one header row and one record row");
});

test("commas, quotes and line breaks stay inside one escaped cell", () => {
  const csv = toDownloadCsv(
    ["Name", "Note"],
    [['Doe, "Jo"', "Line one\nLine two\r\nLine three"]],
  );
  const rows = parseCsv(csv.slice(1));
  assert.deepEqual(rows[1], ['Doe, "Jo"', "Line one\nLine two\r\nLine three"]);
  assert.equal(rows.length, 2);
  assert.equal(escapeDownloadCsvCell('a,"b"'), '"a,""b"""');
});

test("a cell that starts with a formula character gets a single quote first", () => {
  const values = ["=SUM(A1:A2)", "+1+1", "-10", "@SUM(A1:A2)"];
  const csv = toDownloadCsv(
    ["Formula", "Value"],
    [values, ["plain", "31"]],
  );
  const rows = parseCsv(csv.slice(1));
  assert.deepEqual(rows[1], ["'=SUM(A1:A2)", "'+1+1", "'-10", "'@SUM(A1:A2)"]);
  assert.deepEqual(rows[2], ["plain", "31"]);
  assert.equal(escapeDownloadCsvCell('=HYPERLINK("http://example.com","click")'), '"\'=HYPERLINK(""http://example.com"",""click"")"');
});

test("the export route and button keep the client gates and exact label", () => {
  const route = readFileSync("app/(client)/export/route.ts", "utf8");
  for (const required of [
    "getClientSession",
    "isClientRole",
    "requireFeatureEnabled",
    "readListExport",
    "text/csv; charset=utf-8",
    'filename="${result.data.filename}"',
    '"cache-control": "private, no-store"',
    '"x-content-type-options": "nosniff"',
  ]) {
    assert.ok(route.includes(required), `the route must include ${required}`);
  }
  assert.match(route, /if \(!session\.ok \|\| !isClientRole\(session\.data\.role\)\)/);

  const button = readFileSync("components/client/DownloadCsvButton.tsx", "utf8");
  assert.ok(button.includes(">") && button.includes("Download CSV"));
  assert.ok(button.includes("Preparing the CSV...") || readFileSync("lib/toast.ts", "utf8").includes("Preparing the CSV..."));
  const toast = readFileSync("lib/toast.ts", "utf8");
  for (const copy of ["Preparing the CSV...", "The file did not download. Try again."]) {
    assert.ok(toast.includes(copy), `toast copy must include ${copy}`);
  }
});
