import { test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import {
  parseInvoiceReportQuery,
  parsePipelineReportQuery,
  parseReportRangeSlug,
  parseVisitsReportQuery,
  reportInvoicesHref,
  reportPipelineHref,
  reportSlugForKey,
  reportVisitsHref,
} from "@/lib/report-links";
import { ReportRangeLine } from "@/components/shared/ReportRangeLine";

test("report links carry the hyphenated range and real filter names", () => {
  assert.equal(reportSlugForKey("this_month"), "this-month");
  assert.equal(reportSlugForKey("last_month"), "last-month");
  assert.equal(reportSlugForKey("this_quarter"), "this-quarter");
  assert.equal(reportSlugForKey("this_year"), "this-year");
  assert.equal(reportInvoicesHref("this-month", "payments"), "/invoices?range=this-month&filter=payments");
  assert.equal(reportInvoicesHref("last-month", "unpaid"), "/invoices?range=last-month&filter=unpaid");
  assert.equal(reportVisitsHref("this-quarter"), "/visits?range=this-quarter&status=completed");
  assert.equal(
    reportVisitsHref("this-year", "service-1"),
    "/visits?range=this-year&status=completed&service=service-1",
  );
  assert.equal(reportPipelineHref("this-month", "won"), "/pipeline?range=this-month&outcome=won");
  assert.equal(reportPipelineHref("this-month", "lost"), "/pipeline?range=this-month&outcome=lost");
});

test("missing or unknown ranges fall back to no report filter", () => {
  for (const value of [undefined, null, "", "this_month", "bogus", ["this-month"]]) {
    assert.equal(parseReportRangeSlug(value), null);
  }
  assert.equal(parseInvoiceReportQuery({ range: undefined, filter: "payments" }), null);
  assert.equal(parseInvoiceReportQuery({ range: "bogus", filter: "payments" }), null);
  assert.equal(parseInvoiceReportQuery({ range: "this-month", filter: "bogus" }), null);
  assert.equal(parseInvoiceReportQuery({ range: "this-month" }), null);
  assert.equal(parseVisitsReportQuery({ range: "this-month" }), null);
  assert.equal(parseVisitsReportQuery({ status: "completed" }), null);
  assert.equal(parseVisitsReportQuery({ range: "bogus", status: "completed" }), null);
  assert.equal(parsePipelineReportQuery({ range: "this-month" }), null);
  assert.equal(parsePipelineReportQuery({ outcome: "won" }), null);
  assert.equal(parsePipelineReportQuery({ range: "bogus", outcome: "won" }), null);

  assert.deepEqual(parseInvoiceReportQuery({ range: "this-quarter", filter: "unpaid" }), {
    slug: "this-quarter",
    key: "this_quarter",
    filter: "unpaid",
  });
  assert.deepEqual(parseVisitsReportQuery({ range: "last-month", status: "completed" }), {
    slug: "last-month",
    key: "last_month",
  });
  assert.deepEqual(parsePipelineReportQuery({ range: "this-year", outcome: "lost" }), {
    slug: "this-year",
    key: "this_year",
    outcome: "lost",
  });
});

test("the report range line prints the range and can clear it", () => {
  const html = renderToStaticMarkup(
    createElement(ReportRangeLine, {
      title: "This month",
      clearHref: "/invoices",
      filter: { label: "Payments in range", href: "/invoices" },
    }),
  );
  assert.match(html, /Report range:/);
  assert.match(html, />This month</);
  assert.match(html, /href="\/invoices"/);
  assert.match(html, /Clear report range/);
  assert.match(html, /Payments in range/);
  assert.match(html, /Remove Payments in range filter/);
});

test("the report page has one action link per block and each service links to visits", () => {
  const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
  for (const label of [
    "View payments",
    "View unpaid invoices",
    "View visits",
    "View won deals",
    "View lost deals",
  ]) {
    assert.ok(page.includes(label), label);
  }
  assert.match(page, /reportVisitsHref\(rangeSlug, service\.serviceId\)/);
});
