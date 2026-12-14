import { test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ComparisonBars } from "@/components/shared/ComparisonBars";
import { FactList } from "@/components/shared/FactList";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";

function bars(counts) {
  return renderToStaticMarkup(createElement(ComparisonBars, {
    label: "New contacts by source",
    rows: counts.map((count, key) => ({ key: String(key), label: "Web & phone " + key, count })),
  }));
}

test("each bar displays the raw value and scales against the largest count", () => {
  const html = bars([3, 12, 0]);
  assert.match(html, /<figure aria-label="New contacts by source"/);
  assert.deepEqual(Array.from(html.matchAll(/<rect width="([^"]+)"/g), m => m[1]), ["25%", "100%", "0%"]);
  assert.deepEqual(Array.from(html.matchAll(/<strong[^>]*>([^<]*)/g), m => m[1]), ["3", "12", "0"]);
  assert.equal(html.match(/<svg aria-hidden="true"/g)?.length, 3);
  assert.ok(html.includes("Web &amp; phone 0"));
  assert.doesNotMatch(bars([0, 0]), /NaN|Infinity/);
});

test("a long record still exposes each label before its whole value", () => {
  const value = "x".repeat(180);
  const html = renderToStaticMarkup(createElement(FactList, { rows: [["Company", value], ["Phone", "None"]] }));
  assert.ok(html.indexOf("Company") < html.indexOf(value) && html.indexOf(value) < html.indexOf("Phone"));
  assert.equal(html.match(/<dt /g)?.length, 2);
  assert.equal(html.match(/<dd /g)?.length, 2);
});

test("account facts keep the registration help control with its value", () => {
  const help = createElement("button", { type: "button" }, "About registration");
  const html = renderToStaticMarkup(createElement(FactList, { rows: [["Registration", help]] }));
  assert.match(html, /<dt[^>]*>Registration<\/dt><dd[^>]*><button type="button">About registration<\/button><\/dd>/);
});

test("report ranges stay links with one current page, even without scripts", () => {
  const html = renderToStaticMarkup(createElement(ViewSwitcher, {
    label: "Report range",
    items: ["this_month", "last_month", "this_year"].map(value => ({
      value, label: value, href: "/reports?range=" + value, isActive: value === "last_month",
    })),
  }));
  assert.equal(html.match(/aria-current="page"/g)?.length, 1);
  assert.match(html, /<a [^>]*aria-current="page"[^>]*>last_month<\/a>/);
  assert.equal(html.match(/href="\/reports\?range=/g)?.length, 3);
});
