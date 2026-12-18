import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const { contactSearchOrFilter } = await import("@/lib/db/contacts");
const { companySearchOrFilter } = await import("@/lib/db/companies");
const { listCountLine } = await import("@/lib/list-count");

test("contact search covers name, phone, email and company", () => {
  assert.equal(
    contactSearchOrFilter("Ana, Cruz", ["company-1"]),
    "name.ilike.%Ana\\, Cruz%,phone.ilike.%Ana\\, Cruz%,email.ilike.%Ana\\, Cruz%,company_id.in.(company-1)",
  );
  assert.equal(
    contactSearchOrFilter("Ana"),
    "name.ilike.%Ana%,phone.ilike.%Ana%,email.ilike.%Ana%",
  );
});

test("company search covers name and website", () => {
  assert.equal(
    companySearchOrFilter("Acme, Inc_"),
    "name.ilike.%Acme\\, Inc\\_%,website.ilike.%Acme\\, Inc\\_%",
  );
});

test("the list count shows the total or the matching count of it", () => {
  assert.equal(listCountLine({ shown: 24, total: 24, one: "contact", many: "contacts" }), "24 contacts");
  assert.equal(listCountLine({ shown: 3, total: 24, one: "contact", many: "contacts" }), "3 of 24 contacts");
  assert.equal(listCountLine({ shown: 1, total: null, one: "contact", many: "contacts" }), "1 contact");
  assert.equal(listCountLine({ shown: 0, total: 5, one: "company", many: "companies" }), "0 of 5 companies");
});

test("the list pages show counts, search wording, empty lines and touch targets", () => {
  const contactsBrowser = readFileSync("components/client/ContactsBrowser.tsx", "utf8");
  const contactFilters = readFileSync("components/client/ContactFilters.tsx", "utf8");
  const companiesPage = readFileSync("app/(client)/companies/page.tsx", "utf8");
  const contactsPage = readFileSync("app/(client)/contacts/page.tsx", "utf8");

  assert.match(contactsPage, /countContacts\(supabase, tenantId, visibility\)/);
  assert.match(contactsBrowser, /listCountLine\(/);
  assert.match(contactsBrowser, /No contacts match that search\./);
  assert.match(contactsBrowser, /touchTargets/);
  assert.match(contactsBrowser, /onClear=\{clearFilters\}/);
  assert.match(contactFilters, /Name, email, phone, or company/);
  assert.match(contactFilters, /Clear filters/);

  assert.match(companiesPage, /countCompanies\(supabase, tenant\.id\)/);
  assert.match(companiesPage, /listCountLine\(/);
  assert.match(companiesPage, /Name or website/);
  assert.match(companiesPage, /No companies match that search\./);
  assert.match(companiesPage, /CompanyListMark/);
  assert.match(companiesPage, /min-h-11/);
});

test("the Visits help names the summary cards, filters and empty lines", () => {
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  assert.ok(
    guides.includes(
      "The top cards show visits completed, visits coming up, cancelled visits, and visit value for the range and filters you pick. Use **Status** and **Date range** to narrow the list; **Service** shows when you have more than one service. Each row links the person and their company, and opens on the calendar.",
    ),
  );
  for (const line of [
    "No visits coming up in this range.",
    "No visits completed in this range.",
    "No cancelled visits in this range.",
    "No visits for this service in this range.",
  ]) {
    assert.ok(guides.includes(line), `missing empty line ${line}`);
  }
});
