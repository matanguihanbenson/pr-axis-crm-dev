import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The complete deal page: header facts, one actions card with permissions and
 * stage move loading and rollback, stage history order with the acting person,
 * linked quotes and invoices with dates, tasks and visits, the last five
 * activity rows, empty states, help copy and tenant scope.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const { DealHeaderCard } = await import("@/components/client/pipeline/DealHeaderCard");
const { DealDetailSections } = await import("@/components/client/pipeline/DealDetailSections");
const { DealWorkSections } = await import("@/components/client/pipeline/DealWorkSections");
const { DealActivityCard } = await import("@/components/client/pipeline/DealActivityCard");
const { DealActionsCard } = await import("@/components/client/pipeline/DealActionsCard");
const { DEAL_ACTIONS, DEAL_ACTION_EMPTY } = await import("@/lib/deal-words");
const { DEAL_LINKED_EMPTY } = await import("@/lib/db/opportunities");
const { getDealOverview } = await import("@/lib/db/deal-overview");
const { ARTICLES } = await import("@/lib/guides-content");
const { can } = await import("@/lib/auth/roles");
const { formatDate, formatDateTime } = await import("@/lib/utils/format");
const { formatMoney } = await import("@/lib/utils/money");
const { invoiceMoneyWords } = await import("@/lib/invoice-words");

const date = (iso) => formatDate(iso, "UTC");

test("the header shows title, value, stage, owner, linked contact and company, expected close and created date", () => {
  const html = renderToStaticMarkup(
    createElement(DealHeaderCard, {
      title: "Wedding package",
      stageName: "Proposal",
      valueAmount: 2500,
      valueCurrency: "PHP",
      valueEmpty: null,
      owner: "Avery Owner",
      contact: { id: "contact-1", name: "Mia Person" },
      company: { id: "company-1", name: "Mia Studio", logoUrl: null },
      expectedClose: "2026-12-31",
      createdAt: "2026-12-01T10:00:00.000Z",
      timeZone: "UTC",
    }),
  );
  assert.match(html, /<h1[^>]*>Wedding package<\/h1>/);
  assert.match(html, /Proposal/);
  assert.ok(html.includes(formatMoney(2500, "PHP")));
  assert.match(html, /Avery Owner/);
  assert.match(html, /href="\/contacts\/contact-1"/);
  assert.match(html, /href="\/companies\/company-1"/);
  assert.match(html, /Expected close/);
  assert.match(html, /Created/);
  assert.ok(html.includes(date("2026-12-31T12:00:00.000Z")));
  assert.ok(html.includes(date("2026-12-01T10:00:00.000Z")));
  assert.doesNotMatch(html, /Edit deal/);

  const empty = renderToStaticMarkup(
    createElement(DealHeaderCard, {
      title: "Sparse deal",
      stageName: "New",
      valueAmount: null,
      valueCurrency: null,
      valueEmpty: "No value is set on this deal.",
      owner: null,
      contact: null,
      company: null,
      expectedClose: null,
      createdAt: "2026-12-01T10:00:00.000Z",
      timeZone: "UTC",
    }),
  );
  for (const line of [
    "No value is set on this deal.",
    DEAL_LINKED_EMPTY.owner,
    DEAL_LINKED_EMPTY.closeDate,
    DEAL_LINKED_EMPTY.contact,
    DEAL_LINKED_EMPTY.company,
  ]) {
    assert.ok(empty.includes(line), `missing ${line}`);
  }
});

test("stage history is newest first with actor and time, and quotes and invoices show number, status, amount, date and link", () => {
  const data = {
    stageHistory: [
      {
        id: "e2",
        from: "Contacted",
        to: "Proposal",
        actorName: "Second Mover",
        at: "2026-12-10T10:00:00.000Z",
      },
      {
        id: "e1",
        from: "New",
        to: "Contacted",
        actorName: "First Mover",
        at: "2026-12-06T10:00:00.000Z",
      },
    ],
    quotes: [
      {
        id: "q1",
        number: "Q-001",
        title: "Wedding quote",
        href: "/quotes/q1",
        statusWords: "Sent",
        totalCents: 250000,
        currency: "PHP",
        at: "2026-12-08T10:00:00.000Z",
      },
    ],
    invoices: [
      {
        id: "i1",
        number: "INV-001",
        href: "/invoices/i1",
        stateWord: "Sent",
        totalCents: 150000,
        owedCents: 150000,
        currency: "PHP",
        overdue: false,
        at: "2026-12-09T10:00:00.000Z",
      },
    ],
    tasks: [],
    visits: [],
    recentActivity: [],
    openStages: [],
    showQuotes: true,
    showInvoices: true,
    showTasks: false,
    showVisits: false,
  };
  const html = renderToStaticMarkup(
    createElement(DealDetailSections, { data, timeZone: "UTC" }),
  );
  const newer = html.indexOf("Moved from Contacted to Proposal");
  const older = html.indexOf("Moved from New to Contacted");
  assert.ok(newer >= 0 && older > newer, "stage history must be newest first, oldest last");
  assert.match(html, /By Second Mover/);
  assert.match(html, /By First Mover/);
  assert.ok(html.includes(formatDateTime("2026-12-10T10:00:00.000Z", "UTC")));
  assert.ok(html.includes(formatDateTime("2026-12-06T10:00:00.000Z", "UTC")));
  assert.match(html, /href="\/quotes\/q1"/);
  assert.match(html, /Q-001/);
  assert.match(html, /Sent/);
  assert.ok(html.includes(invoiceMoneyWords(250000, "PHP")));
  assert.ok(html.includes(date("2026-12-08T10:00:00.000Z")));
  assert.match(html, /href="\/invoices\/i1"/);
  assert.match(html, /INV-001/);
  assert.ok(html.includes(invoiceMoneyWords(150000, "PHP")));
  assert.ok(html.includes(date("2026-12-09T10:00:00.000Z")));

  const empty = renderToStaticMarkup(
    createElement(DealDetailSections, {
      data: { ...data, stageHistory: [], quotes: [], invoices: [] },
      timeZone: "UTC",
    }),
  );
  for (const line of [
    DEAL_LINKED_EMPTY.stageHistory,
    DEAL_LINKED_EMPTY.quotes,
    DEAL_LINKED_EMPTY.invoices,
  ]) {
    assert.ok(empty.includes(line), `missing ${line}`);
  }

  const noQuotes = renderToStaticMarkup(
    createElement(DealDetailSections, {
      data: { ...data, showQuotes: false, showInvoices: false },
      timeZone: "UTC",
    }),
  );
  assert.doesNotMatch(noQuotes, />Quotes</);
  assert.doesNotMatch(noQuotes, />Invoices</);
});

test("tasks show due date and owner, visits link to the contact, and empty lists read plainly", () => {
  const data = {
    stageHistory: [],
    quotes: [],
    invoices: [],
    tasks: [
      {
        id: "t1",
        title: "Send contract",
        dueDate: "2026-12-22",
        dueWords: "Due 22 Dec",
        dueLabel: "Dec 22, 2026",
        ownerName: "Avery Owner",
        href: "/tasks/t1",
      },
    ],
    visits: [
      {
        id: "v1",
        day: "Wed, Dec 23",
        time: "10:00 AM",
        name: "Site check",
        statusWords: "Booked",
        staffName: "Mia Staff",
        href: "/contacts/c1?tab=visits",
        cancelled: false,
      },
    ],
    recentActivity: [],
    openStages: [],
    showQuotes: false,
    showInvoices: false,
    showTasks: true,
    showVisits: true,
  };
  const html = renderToStaticMarkup(
    createElement(DealWorkSections, { data, workWord: "visit" }),
  );
  assert.match(html, /href="\/tasks\/t1"/);
  assert.match(html, /Send contract/);
  assert.match(html, /Due 22 Dec/);
  assert.match(html, /Dec 22, 2026/);
  assert.match(html, /Owner: Avery Owner/);
  assert.match(html, /href="\/contacts\/c1\?tab=visits"/);
  assert.match(html, /Site check/);
  assert.match(html, /Mia Staff/);
  assert.match(html, /Booked/);

  const empty = renderToStaticMarkup(
    createElement(DealWorkSections, {
      data: { ...data, tasks: [], visits: [] },
      workWord: "visit",
    }),
  );
  assert.ok(empty.includes(DEAL_ACTION_EMPTY.noTask));
  assert.ok(empty.includes(DEAL_ACTION_EMPTY.noVisit));

  const hidden = renderToStaticMarkup(
    createElement(DealWorkSections, {
      data: { ...data, showTasks: false, showVisits: false },
      workWord: "visit",
    }),
  );
  assert.doesNotMatch(hidden, />Tasks</);
  assert.doesNotMatch(hidden, />Visits</);
});

test("recent activity shows who and when, and its empty line is plain", () => {
  const entries = [
    {
      id: "a1",
      sentence: "Fourth Actor updated deal Wedding package.",
      actor: "Fourth Actor",
      at: "2026-12-14T10:00:00.000Z",
    },
    {
      id: "a2",
      sentence: "Third Actor updated deal Wedding package.",
      actor: "Third Actor",
      at: "2026-12-12T10:00:00.000Z",
    },
  ];
  const html = renderToStaticMarkup(
    createElement(DealActivityCard, { entries, timeZone: "UTC" }),
  );
  assert.match(html, /Fourth Actor updated deal Wedding package\./);
  assert.ok(html.includes(formatDateTime("2026-12-14T10:00:00.000Z", "UTC")));
  assert.match(html, /Recent activity/);

  const empty = renderToStaticMarkup(
    createElement(DealActivityCard, { entries: [], timeZone: "UTC" }),
  );
  assert.ok(empty.includes(DEAL_ACTION_EMPTY.noActivity));
});

test("a reader without write permission sees the actions card read only, and edit stays on the board", () => {
  assert.equal(can("client_admin", "contacts.write"), true);
  assert.equal(can("client_user", "contacts.write"), true);
  assert.equal(can("praxis_admin", "contacts.write"), false);

  const readOnly = renderToStaticMarkup(
    createElement(DealActionsCard, {
      dealId: "d1",
      dealTitle: "Deal",
      currentStageId: "s1",
      currentStageName: "New",
      openStages: [
        { id: "s1", name: "New" },
        { id: "s2", name: "Proposal" },
      ],
      canWrite: false,
      closed: false,
    }),
  );
  assert.ok(readOnly.includes(DEAL_ACTIONS.readOnly));
  assert.doesNotMatch(readOnly, /Move deal/);
  assert.doesNotMatch(readOnly, />Archive</);
  assert.doesNotMatch(readOnly, />Remove</);

  const page = readFileSync("app/(client)/pipeline/[id]/page.tsx", "utf8");
  const actions = readFileSync("components/client/pipeline/DealActionsCard.tsx", "utf8");
  const board = readFileSync("components/client/PipelineView.tsx", "utf8");
  const header = readFileSync("components/client/pipeline/DealHeaderCard.tsx", "utf8");
  assert.match(page, /const canWrite = can\(role, "contacts\.write"\);/);
  assert.match(page, /canWrite=\{canWrite\}/);
  assert.match(page, /!deal\.closed_at && canWrite \?/);
  assert.match(actions, /if \(!props\.canWrite\)/);
  assert.match(actions, /<LeadActions leads=\{\[lead\]\} hideEdit \/>/);
  assert.match(board, /label: "Edit deal"/);
  assert.doesNotMatch(header, /Edit deal/);
  assert.doesNotMatch(page, /Edit deal/);
});

test("stage move uses the loading toast, waits for the server and rolls back with a plain line", () => {
  assert.equal(DEAL_ACTIONS.movingToast, "Moving the deal...");
  const actions = readFileSync("components/client/pipeline/DealActionsCard.tsx", "utf8");
  assert.match(actions, /useOptimisticSave<string, \{ stageId: string; name: string \}>/);
  assert.match(actions, /loading: DEAL_ACTIONS\.movingToast/);
  assert.match(actions, /moveOpportunityAction\(dealId, nextStageId\)/);
  assert.match(actions, /setSelectedStageId\(currentStageId\)/);
  assert.match(actions, /role="alert"/);
  assert.match(actions, /router\.refresh\(\)/);
  assert.match(actions, /toastFailed\("move the deal", message\)/);
});

test("the pipeline help article has numbered steps that match the page and no dead files", () => {
  const article = ARTICLES.find(
    (entry) => entry.topic === "pipeline" && entry.slug === "the-deal-page",
  );
  assert.ok(article, "the-deal-page article is missing");
  assert.ok(article.steps.length >= 8, `expected 8+ steps, got ${article.steps.length}`);
  for (const label of [
    "Owner",
    "Expected close",
    "Created",
    "Actions",
    "Move deal",
    "Moving the deal...",
    "Stage history",
    "Team member",
    "Quotes",
    "Invoices",
    "Tasks",
    "Visits",
    "Recent activity",
    "You can read this deal but you cannot change it.",
  ]) {
    assert.ok(article.labels.includes(label), `help labels missing ${label}`);
  }
  const help = `${article.answer} ${article.steps.map((step) => `${step.text} ${step.see ?? ""}`).join(" ")}`;
  assert.match(help, /activity log/i);
  assert.match(help, /oldest last/i);
  assert.match(help, /Moving the deal\.\.\./);
  for (const route of ["/pipeline", "/pipeline/[id]", "/contacts/[id]", "/companies/[id]", "/tasks/[id]"]) {
    assert.ok(article.routes.includes(route), `help routes missing ${route}`);
  }
  assert.ok(article.source.includes("lib/db/deal-overview.ts"));
  assert.ok(!article.source.includes("deal-timeline.ts"));
  for (const path of [
    "app/(client)/pipeline/[id]/page.tsx",
    "components/client/pipeline/DealActionsCard.tsx",
    "components/client/pipeline/DealDetailSections.tsx",
    "components/client/pipeline/DealWorkSections.tsx",
    "components/client/pipeline/DealActivityCard.tsx",
    "lib/db/deal-overview.ts",
    "lib/deal-words.ts",
  ]) {
    assert.ok(existsSync(path), `missing source ${path}`);
  }
  assert.equal(existsSync("components/client/DealTimeline.tsx"), false);
  assert.equal(existsSync("lib/db/deal-timeline.ts"), false);
  assert.equal(existsSync("tests/deal-timeline.test.mjs"), false);
});

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP deal overview database test: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stamp = Date.now();
  const tenants = [];
  const users = [];
  const today = "2026-12-20";
  const now = new Date("2026-12-20T09:00:00.000Z");

  let tenantA;
  let tenantB;
  let ownerAId;
  let ownerAName;
  let ownerBId;
  let pipelineA;
  let stagesA;
  let contactId;
  let companyId;
  let dealId;
  let dealEmptyId;
  let dealFallbackId;
  let dealBId;
  let taskId;
  let quoteId;
  let quoteNumber;
  let invoiceNumber;
  let dealTitle;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Deal overview QA ${label} ${stamp}`,
        slug: `deal-overview-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        currency_code: "PHP",
        timezone: "Asia/Manila",
        work_word: "visit",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeOwner(tenantId, label, fullName) {
    const email = `deal-overview-${label}-${stamp}@example.com`;
    const password = `Deal-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId, full_name: fullName })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    return { id: created.data.user.id };
  }

  async function defaultStages(tenantId) {
    const { data: pipeline, error } = await service
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("is_default", true)
      .single();
    assert.equal(error, null, String(error));
    const { data: stages, error: stageError } = await service
      .from("pipeline_stages")
      .select("id, name, is_won, is_lost, position")
      .eq("tenant_id", tenantId)
      .eq("pipeline_id", pipeline.id)
      .order("position", { ascending: true });
    assert.equal(stageError, null, String(stageError));
    const open = stages.filter((stage) => !stage.is_won && !stage.is_lost);
    assert.ok(open.length >= 2, "seed pipeline needs two open stages");
    return { pipelineId: pipeline.id, stages: open };
  }

  async function makeContact(tenantId, name, company) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone: `+1668${String(stamp).slice(-6)}`,
        source: "manual",
        lifecycle: "lead",
        company_id: company ?? null,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    const ownerA = await makeOwner(tenantA, "a", "Avery Owner");
    const ownerB = await makeOwner(tenantB, "b", "Bella Owner");
    ownerAId = ownerA.id;
    ownerBId = ownerB.id;
    ownerAName = "Avery Owner";
    const setupA = await defaultStages(tenantA);
    pipelineA = setupA.pipelineId;
    stagesA = setupA.stages;
    const setupB = await defaultStages(tenantB);

    const { data: company, error: companyError } = await service
      .from("companies")
      .insert({ tenant_id: tenantA, name: `Deal Overview Co ${stamp}` })
      .select("id")
      .single();
    assert.equal(companyError, null, String(companyError));
    companyId = company.id;
    contactId = await makeContact(tenantA, "Overview Person", companyId);
    const emptyContactId = await makeContact(tenantA, "Empty Overview Person", null);
    const fallbackContactId = await makeContact(tenantA, "Fallback Person", null);
    const contactB = await makeContact(tenantB, "Foreign Overview Person", null);

    dealTitle = `Overview Deal ${stamp}`;
    const foreignTitle = `Foreign Deal ${stamp}`;
    const { data: deal, error: dealError } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantA,
        pipeline_id: pipelineA,
        stage_id: stagesA[0].id,
        contact_id: contactId,
        title: dealTitle,
        next_action: "Review this deal",
        value_amount: 2500,
        value_currency_code: "PHP",
        value_original_amount: 2500,
        value_original_currency: "PHP",
        expected_close_date: "2027-01-15",
        created_at: "2026-12-01T08:00:00.000Z",
        updated_at: "2026-12-01T08:00:00.000Z",
      })
      .select("id")
      .single();
    assert.equal(dealError, null, String(dealError));
    dealId = deal.id;

    const movedOne = await service
      .from("opportunities")
      .update({ stage_id: stagesA[1].id })
      .eq("id", dealId);
    assert.equal(movedOne.error, null, String(movedOne.error));
    const movedTwo = await service
      .from("opportunities")
      .update({ stage_id: stagesA[2].id })
      .eq("id", dealId);
    assert.equal(movedTwo.error, null, String(movedTwo.error));

    const { data: events, error: eventsError } = await service
      .from("opportunity_stage_events")
      .select("id, from_stage_id, to_stage_id")
      .eq("opportunity_id", dealId);
    assert.equal(eventsError, null, String(eventsError));
    assert.equal(events.length, 2);
    const firstEvent = events.find((event) => event.from_stage_id === stagesA[0].id);
    const secondEvent = events.find((event) => event.from_stage_id === stagesA[1].id);
    assert.ok(firstEvent && secondEvent);
    await service
      .from("opportunity_stage_events")
      .update({ moved_at: "2026-12-06T10:00:00.000Z" })
      .eq("id", firstEvent.id);
    await service
      .from("opportunity_stage_events")
      .update({ moved_at: "2026-12-10T10:00:00.000Z" })
      .eq("id", secondEvent.id);

    const { error: activityError } = await service.from("activity_log").insert([
      {
        tenant_id: tenantA,
        actor_name: "Ana Creator",
        action: "deal.created",
        target_type: "deal",
        target_label: dealTitle,
        created_at: "2026-12-01T08:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Old Actor",
        action: "deal.updated",
        target_type: "deal",
        target_label: dealTitle,
        created_at: "2026-12-05T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "First Mover",
        action: "deal.updated",
        target_type: "deal",
        target_label: dealTitle,
        created_at: "2026-12-06T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Second Mover",
        action: "deal.updated",
        target_type: "deal",
        target_label: dealTitle,
        created_at: "2026-12-10T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Third Actor",
        action: "deal.updated",
        target_type: "deal",
        target_label: dealTitle,
        created_at: "2026-12-12T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_name: "Fourth Actor",
        action: "deal.updated",
        target_type: "deal",
        target_label: dealTitle,
        created_at: "2026-12-14T10:00:00.000Z",
      },
      {
        tenant_id: tenantB,
        actor_name: "Intruder Actor",
        action: "deal.updated",
        target_type: "deal",
        target_label: dealTitle,
        created_at: "2026-12-19T10:00:00.000Z",
      },
      {
        tenant_id: tenantB,
        actor_name: "Bella Owner",
        action: "deal.updated",
        target_type: "deal",
        target_label: foreignTitle,
        created_at: "2026-12-18T10:00:00.000Z",
      },
    ]);
    assert.equal(activityError, null, String(activityError));

    const quote = await service
      .from("quotes")
      .insert({
        tenant_id: tenantA,
        contact_id: contactId,
        title: "Wedding quote",
        created_at: "2026-12-08T10:00:00.000Z",
      })
      .select("id, number")
      .single();
    assert.equal(quote.error, null, String(quote.error));
    quoteId = quote.data.id;
    quoteNumber = quote.data.number;

    invoiceNumber = `INV-OVW-${stamp}`;
    const invoice = await service.from("customer_invoices").insert({
      tenant_id: tenantA,
      number: invoiceNumber,
      company_id: companyId,
      contact_id: contactId,
      issue_date: "2026-12-09",
      due_date: "2027-01-09",
      currency: "PHP",
      state: "draft",
      total_cents: 150000,
      created_at: "2026-12-09T10:00:00.000Z",
    });
    assert.equal(invoice.error, null, String(invoice.error));

    const task = await service
      .from("tasks")
      .insert({
        tenant_id: tenantA,
        title: "Send contract",
        due_date: "2026-12-22",
        owner: ownerAId,
        opportunity_id: dealId,
        status: "open",
      })
      .select("id")
      .single();
    assert.equal(task.error, null, String(task.error));
    taskId = task.data.id;

    const doneTask = await service.from("tasks").insert({
      tenant_id: tenantA,
      title: "Finished task",
      due_date: "2026-12-21",
      owner: ownerAId,
      opportunity_id: dealId,
      status: "done",
      done_at: "2026-12-19T10:00:00.000Z",
    });
    assert.equal(doneTask.error, null, String(doneTask.error));

    const visit = await service.from("appointments").insert({
      tenant_id: tenantA,
      contact_id: contactId,
      title: "Site check",
      starts_at: "2026-12-23T02:00:00.000Z",
      ends_at: "2026-12-23T03:00:00.000Z",
      status: "booked",
      staff_user_id: ownerAId,
    });
    assert.equal(visit.error, null, String(visit.error));

    const emptyDeal = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantA,
        pipeline_id: pipelineA,
        stage_id: stagesA[0].id,
        contact_id: emptyContactId,
        title: `Empty Overview ${stamp}`,
        next_action: "Review this deal",
        created_at: "2026-12-01T08:00:00.000Z",
      })
      .select("id")
      .single();
    assert.equal(emptyDeal.error, null, String(emptyDeal.error));
    dealEmptyId = emptyDeal.data.id;

    const fallbackDeal = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantA,
        pipeline_id: pipelineA,
        stage_id: stagesA[0].id,
        contact_id: fallbackContactId,
        title: `Fallback Overview ${stamp}`,
        next_action: "Review this deal",
        created_at: "2026-12-01T08:00:00.000Z",
      })
      .select("id")
      .single();
    assert.equal(fallbackDeal.error, null, String(fallbackDeal.error));
    dealFallbackId = fallbackDeal.data.id;
    const fallbackMove = await service
      .from("opportunities")
      .update({ stage_id: stagesA[1].id })
      .eq("id", dealFallbackId);
    assert.equal(fallbackMove.error, null, String(fallbackMove.error));

    const foreignDeal = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantB,
        pipeline_id: setupB.pipelineId,
        stage_id: setupB.stages[0].id,
        contact_id: contactB,
        title: foreignTitle,
        next_action: "Review this deal",
        created_at: "2026-12-01T08:00:00.000Z",
      })
      .select("id")
      .single();
    assert.equal(foreignDeal.error, null, String(foreignDeal.error));
    dealBId = foreignDeal.data.id;
  });

  afterAll(async () => {
    for (const id of tenants) {
      await service.from("tasks").delete().eq("tenant_id", id);
      await service.from("appointments").delete().eq("tenant_id", id);
      await service.from("activity_log").delete().eq("tenant_id", id);
      await service.from("customer_invoices").delete().eq("tenant_id", id);
      await service.from("quotes").delete().eq("tenant_id", id);
      await service.from("opportunities").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
      await service.from("companies").delete().eq("tenant_id", id);
      await service.from("audit_log").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the overview loads stage history, quotes, invoices, tasks, visits, activity and open stages", async () => {
    const loaded = await getDealOverview(service, tenantA, dealId, {
      timeZone: "UTC",
      today,
      now,
      currency: "PHP",
      features: { hasQuotes: true, hasCalendar: true, hasTasks: true },
    });
    assert.equal(loaded.ok, true, JSON.stringify(loaded));
    if (!loaded.ok || !loaded.data) throw new Error("overview did not load");
    const data = loaded.data;

    assert.equal(data.showQuotes, true);
    assert.equal(data.showInvoices, true);
    assert.equal(data.showTasks, true);
    assert.equal(data.showVisits, true);

    assert.equal(data.stageHistory.length, 2);
    assert.equal(data.stageHistory[0].from, stagesA[1].name);
    assert.equal(data.stageHistory[0].to, stagesA[2].name);
    assert.equal(data.stageHistory[0].actorName, "Second Mover");
    assert.equal(data.stageHistory[1].from, stagesA[0].name);
    assert.equal(data.stageHistory[1].to, stagesA[1].name);
    assert.equal(data.stageHistory[1].actorName, "First Mover");
    assert.ok(data.stageHistory[0].at > data.stageHistory[1].at, "newest stage change first");

    assert.equal(data.quotes.length, 1);
    assert.equal(data.quotes[0].id, quoteId);
    assert.equal(data.quotes[0].number, quoteNumber);
    assert.equal(data.quotes[0].href, `/quotes/${quoteId}`);
    assert.ok(data.quotes[0].at.startsWith("2026-12-08T10:00:00"));
    assert.equal(data.invoices.length, 1);
    assert.equal(data.invoices[0].number, invoiceNumber);
    assert.equal(data.invoices[0].href.startsWith("/invoices/"), true);
    assert.equal(data.invoices[0].totalCents, 150000);
    assert.ok(data.invoices[0].at.startsWith("2026-12-09T10:00:00"));

    assert.equal(data.tasks.length, 1);
    assert.equal(data.tasks[0].id, taskId);
    assert.equal(data.tasks[0].title, "Send contract");
    assert.equal(data.tasks[0].ownerName, ownerAName);
    assert.equal(data.tasks[0].dueWords, "Due 22 Dec");
    assert.equal(data.tasks[0].dueLabel, "Dec 22, 2026");
    assert.equal(data.tasks[0].href, `/tasks/${taskId}`);

    assert.equal(data.visits.length, 1);
    assert.equal(data.visits[0].name, "Site check");
    assert.equal(data.visits[0].staffName, ownerAName);
    assert.equal(data.visits[0].statusWords, "Booked");
    assert.equal(data.visits[0].href, `/contacts/${contactId}?tab=visits`);

    assert.equal(data.recentActivity.length, 5);
    assert.equal(data.recentActivity[0].actor, "Fourth Actor");
    assert.equal(data.recentActivity[4].actor, "Old Actor");
    assert.ok(data.recentActivity[0].sentence.includes("Fourth Actor"));
    assert.ok(data.recentActivity[4].sentence.includes(dealTitle));
    assert.equal(
      data.recentActivity.some((entry) => entry.actor === "Intruder Actor"),
      false,
      "another business's activity row leaked in",
    );
    const times = data.recentActivity.map((entry) => entry.at);
    assert.deepEqual(times, [...times].sort((a, b) => b.localeCompare(a)));

    assert.ok(data.openStages.length >= 2);
    assert.ok(data.openStages.every((stage) => stagesA.some((open) => open.id === stage.id)));
    assert.ok(!data.openStages.some((stage) => stage.name === "Won" || stage.name === "Lost"));

    const fallback = await getDealOverview(service, tenantA, dealFallbackId, {
      timeZone: "UTC",
      today,
      now,
    });
    assert.equal(fallback.ok, true, JSON.stringify(fallback));
    if (fallback.ok && fallback.data) {
      assert.equal(fallback.data.stageHistory.length, 1);
      assert.equal(fallback.data.stageHistory[0].actorName, "Team member");
    }
  });

  test("a deal with no related records shows every empty state", async () => {
    const loaded = await getDealOverview(service, tenantA, dealEmptyId, {
      timeZone: "UTC",
      today,
      now,
      currency: "PHP",
      features: { hasQuotes: true, hasCalendar: true, hasTasks: true },
    });
    assert.equal(loaded.ok, true, JSON.stringify(loaded));
    if (!loaded.ok || !loaded.data) throw new Error("empty overview did not load");
    const data = loaded.data;
    assert.deepEqual(data.stageHistory, []);
    assert.deepEqual(data.quotes, []);
    assert.deepEqual(data.invoices, []);
    assert.deepEqual(data.tasks, []);
    assert.deepEqual(data.visits, []);
    assert.deepEqual(data.recentActivity, []);
    assert.ok(data.openStages.length >= 2);
    assert.equal(data.showQuotes, true);
    assert.equal(data.showTasks, true);
    assert.equal(data.showVisits, true);
  });

  test("the overview reads only the given tenant's deal and records", async () => {
    const foreign = await getDealOverview(service, tenantA, dealBId, {
      timeZone: "UTC",
      today,
      now,
    });
    assert.equal(foreign.ok, true, JSON.stringify(foreign));
    if (foreign.ok) assert.equal(foreign.data, null);

    const own = await getDealOverview(service, tenantB, dealBId, {
      timeZone: "UTC",
      today,
      now,
      features: { hasQuotes: true, hasCalendar: true, hasTasks: true },
    });
    assert.equal(own.ok, true, JSON.stringify(own));
    if (own.ok && own.data) {
      assert.deepEqual(own.data.quotes, []);
      assert.deepEqual(own.data.invoices, []);
      assert.deepEqual(own.data.tasks, []);
      assert.deepEqual(own.data.visits, []);
      assert.equal(own.data.recentActivity.length, 1);
      assert.equal(own.data.recentActivity[0].actor, "Bella Owner");
    }

    // The activity row with the same deal title in the other business is not
    // in this business's five rows.
    const loaded = await getDealOverview(service, tenantA, dealId, {
      timeZone: "UTC",
      today,
      now,
      features: { hasQuotes: true, hasCalendar: true, hasTasks: true },
    });
    assert.equal(loaded.ok, true, JSON.stringify(loaded));
    if (loaded.ok && loaded.data) {
      assert.equal(loaded.data.recentActivity.length, 5);
      assert.equal(loaded.data.recentActivity.some((row) => row.actor === "Intruder Actor"), false);
      assert.equal(loaded.data.quotes.length, 1);
      assert.equal(loaded.data.invoices.length, 1);
      assert.equal(loaded.data.tasks.length, 1);
      assert.equal(loaded.data.visits.length, 1);
    }
  });
}
