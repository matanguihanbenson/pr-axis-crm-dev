import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The Pipeline board says its numbers in words. This test writes a known board:
 * one open stage with two deals, one with a deal that has no value and one in
 * another currency, one with a deal quiet for thirteen days, one with a deal
 * quiet for fourteen, and one stage with no card. It then reads the board and
 * checks the words, the column headers, the two needs-a-person blocks, and that
 * a lost deal leaves the open money.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP pipeline board test: Supabase environment is not set.");
} else {
  const { listOpportunityCards } = await import("@/lib/db/opportunities");
  const { DEFAULT_NEXT_ACTION, owedLine } = await import("@/components/client/pipeline/deal-labels");
  const { listPipelines, listStagesForPipeline } = await import("@/lib/db/pipeline");
  const { attachPipelineCardFacts } = await import("@/lib/db/pipeline-card-facts");
  const { PipelineStageHeading } = await import("@/components/client/pipeline/PipelineStageHeading");
  const { PipelineValueHeader } = await import("@/components/client/pipeline/PipelineValueHeader");
  const {
    BOARD_EMPTY,
    BOARD_NO_VALUE_NOTE,
    bandSentence,
    boardSummary,
    stageEmptySentence,
  } = await import("@/lib/db/opportunities-board");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const TODAY = "2026-12-14";
  const NOW = new Date("2026-12-14T12:00:00Z");
  const stamp = Date.now();
  const tenants = [];
  const users = [];
  let tenantA;
  let clientA;
  let pipelineA;
  let stagesA;
  let emptyStageName;
  let pipelineB;
  let stageB;
  const ids = {};

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Board QA ${label} ${stamp}`,
        slug: `board-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        currency_code: "USD",
        timezone: "UTC",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label) {
    const email = `board-${label}-${stamp}@example.com`;
    const password = `Board-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return signed;
  }

  async function makeContact(tenantId, name, lastActivity) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone: `+1668${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`,
        source: "manual",
        lifecycle: "lead",
        last_activity_at: lastActivity,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeDeal(tenantId, pipelineId, stageId, contactId, fields) {
    const { data, error } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantId,
        pipeline_id: pipelineId,
        stage_id: stageId,
        contact_id: contactId,
        title: `Board deal ${stamp} ${Math.random().toString(36).slice(2, 7)}`,
        // The column is never empty, so "no next step" is the creation words.
        next_action: "next" in fields ? (fields.next ?? DEFAULT_NEXT_ACTION) : "Call back",
        value_amount: fields.value ?? null,
        value_currency_code: fields.currency ?? null,
        expected_close_date: fields.close ?? null,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  let excludedContact;

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    const tenantB = await makeTenant("b");
    clientA = await makeUser(tenantA, "a");
    const clientB = await makeUser(tenantB, "b");

    const pipelines = await listPipelines(service, tenantA);
    assert.equal(pipelines.ok, true, JSON.stringify(pipelines));
    pipelineA = pipelines.data[0].id;
    const stages = await listStagesForPipeline(service, pipelineA);
    assert.equal(stages.ok, true, JSON.stringify(stages));
    stagesA = stages.data.filter((stage) => !stage.is_won && !stage.is_lost);
    assert.ok(stagesA.length >= 3, "the default pipeline has at least three open stages");

    // A stage nothing reached, so the empty sentence has its own name.
    emptyStageName = `Site visit ${String(stamp).slice(-4)}`;
    const extra = await service
      .from("pipeline_stages")
      .insert({ tenant_id: tenantA, pipeline_id: pipelineA, name: emptyStageName, position: 50 })
      .select("id, is_won, is_lost, name")
      .single();
    assert.equal(extra.error, null, String(extra.error));
    stagesA.push(extra.data);

    const shared = await makeContact(tenantA, "Shared Person", null);
    const quiet13 = await makeContact(tenantA, "Quiet Thirteen", "2026-12-01T12:00:00Z");
    ids.quiet13Contact = quiet13;
    const quiet14 = await makeContact(tenantA, "Quiet Fourteen", "2026-11-30T12:00:00Z");
    excludedContact = await makeContact(tenantA, "Lost Person", null);

    // In the seven-day block: closes in the window, no next step.
    ids.closesSoon = await makeDeal(tenantA, pipelineA, stagesA[0].id, shared, {
      value: 5000,
      currency: "USD",
      close: "2026-12-20",
      next: null,
    });
    // Has a next step, so it is not in the block.
    ids.hasNextStep = await makeDeal(tenantA, pipelineA, stagesA[0].id, shared, {
      value: 2000,
      currency: "USD",
      close: "2026-12-18",
      next: "Call back",
    });
    // No value: counted in the deals, not in the money.
    ids.noValue = await makeDeal(tenantA, pipelineA, stagesA[1].id, shared, {
      close: "2026-12-16",
      next: null,
    });
    // Another currency: counted in the deals, not in this business's money.
    ids.otherCurrency = await makeDeal(tenantA, pipelineA, stagesA[1].id, shared, {
      value: 1200,
      currency: "EUR",
      close: "2027-03-01",
    });
    ids.quiet13 = await makeDeal(tenantA, pipelineA, stagesA[2].id, quiet13, {
      value: 3000,
      currency: "USD",
      close: "2027-02-10",
    });
    ids.quiet14 = await makeDeal(tenantA, pipelineA, stagesA[2].id, quiet14, {
      value: 4000,
      currency: "USD",
      close: "2027-01-15",
    });
    // Closed as lost during the last test.
    ids.toLose = await makeDeal(tenantA, pipelineA, stagesA[2].id, excludedContact, {
      value: 7000,
      currency: "USD",
      close: "2027-01-20",
    });
    // A closed deal still standing in an open stage: not open money.
    ids.closedInOpenStage = await makeDeal(tenantA, pipelineA, stagesA[0].id, shared, {
      value: 8000,
      currency: "USD",
      close: "2027-01-10",
    });
    const closedAt = await service
      .from("opportunities")
      .update({ closed_at: "2026-12-05T10:00:00Z" })
      .eq("id", ids.closedInOpenStage);
    assert.equal(closedAt.error, null, String(closedAt.error));

    const invoices = await service.from("customer_invoices").insert([
      {
        tenant_id: tenantA,
        number: `INV-${stamp}-1`,
        contact_id: quiet13,
        issue_date: "2026-11-18",
        due_date: "2026-12-02",
        currency: "USD",
        state: "sent",
        total_cents: 30000,
      },
      {
        tenant_id: tenantA,
        number: `INV-${stamp}-2`,
        contact_id: quiet13,
        issue_date: "2026-11-24",
        due_date: "2026-12-08",
        currency: "USD",
        state: "sent",
        total_cents: 15000,
      },
      {
        tenant_id: tenantA,
        number: `INV-${stamp}-3`,
        contact_id: shared,
        issue_date: "2026-11-01",
        due_date: "2026-11-15",
        currency: "USD",
        state: "draft",
        total_cents: 99900,
      },
      {
        tenant_id: tenantA,
        number: `INV-${stamp}-4`,
        contact_id: shared,
        issue_date: "2026-11-01",
        due_date: "2026-11-15",
        currency: "USD",
        state: "paid",
        total_cents: 88800,
      },
    ]);
    assert.equal(invoices.error, null, String(invoices.error));

    const pipelinesB = await listPipelines(service, tenantB);
    pipelineB = pipelinesB.data[0].id;
    const stagesB = await listStagesForPipeline(service, pipelineB);
    const openB = stagesB.data.find((stage) => !stage.is_won && !stage.is_lost);
    stageB = openB.id;
    const personB = await makeContact(tenantB, "Other Business Person", null);
    ids.otherBusiness = await makeDeal(tenantB, pipelineB, openB.id, personB, {
      value: 88888,
      currency: "USD",
      close: "2026-12-19",
    });

    const archived = await service.from("opportunity_archive").insert([
      {
        tenant_id: tenantA,
        opportunity_id: crypto.randomUUID(),
        contact_id: shared,
        contact_name: "Won USD",
        contact_lifecycle: "won",
        pipeline_id: pipelineA,
        stage_id: stagesA[2].id,
        stage_name: stagesA[2].name,
        title: "Won USD deal",
        value_amount: 2500,
        value_currency_code: "USD",
        archived_at: "2026-12-10T10:00:00.000Z",
        row: {},
      },
      {
        tenant_id: tenantA,
        opportunity_id: crypto.randomUUID(),
        contact_id: shared,
        contact_name: "Won EUR",
        contact_lifecycle: "won",
        pipeline_id: pipelineA,
        stage_id: stagesA[2].id,
        stage_name: stagesA[2].name,
        title: "Won EUR deal",
        value_amount: 900,
        value_currency_code: "EUR",
        archived_at: "2026-12-11T10:00:00.000Z",
        row: {},
      },
      {
        tenant_id: tenantA,
        opportunity_id: crypto.randomUUID(),
        contact_id: shared,
        contact_name: "Won last month",
        contact_lifecycle: "won",
        pipeline_id: pipelineA,
        stage_id: stagesA[2].id,
        stage_name: stagesA[2].name,
        title: "Won November deal",
        value_amount: 5000,
        value_currency_code: "USD",
        archived_at: "2026-11-20T10:00:00.000Z",
        row: {},
      },
      {
        tenant_id: tenantB,
        opportunity_id: crypto.randomUUID(),
        contact_id: personB,
        contact_name: "Other business won",
        contact_lifecycle: "won",
        pipeline_id: pipelineB,
        stage_id: stageB,
        stage_name: openB.name,
        title: "Other business won deal",
        value_amount: 8888,
        value_currency_code: "USD",
        archived_at: "2026-12-11T10:00:00.000Z",
        row: {},
      },
    ]);
    assert.equal(archived.error, null, String(archived.error));
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
    for (const id of tenants) {
      await service.from("opportunity_archive").delete().eq("tenant_id", id);
      await service.from("opportunities").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  async function board() {
    const cards = await listOpportunityCards(clientA, pipelineA, { openLeadsOnly: true });
    assert.equal(cards.ok, true, JSON.stringify(cards));
    const summary = boardSummary(cards.data, stagesA, {
      today: TODAY,
      currency: "USD",
      now: NOW,
    });
    return { cards: cards.data, summary };
  }

  test("each open card carries its client's money owed from one board read", async () => {
    const { cards } = await board();
    const withFacts = await attachPipelineCardFacts(clientA, tenantA, cards, TODAY);
    assert.equal(withFacts.ok, true, JSON.stringify(withFacts));
    if (!withFacts.ok) return;
    const quiet = withFacts.data.find((card) => card.id === ids.quiet13);
    assert.ok(quiet, "the quiet deal card is present");
    assert.deepEqual(quiet.money_owed, {
      owedCents: 45000,
      currency: "USD",
      oldestDaysLate: 12,
    });
    assert.equal(owedLine(quiet.money_owed), "$450 owed, oldest 12 days late");
    const sharedCard = withFacts.data.find((card) => card.id === ids.noValue);
    assert.equal(sharedCard.money_owed, null, "draft and paid invoices are not owed");
    assert.equal(owedLine(sharedCard.money_owed), null);
  });

  test("only this business's deals are read and totalled", async () => {
    const { cards, summary } = await board();
    assert.equal(
      cards.some((card) => card.id === ids.otherBusiness),
      false,
      "the other business's deal is not on this board",
    );
    assert.equal(cards.length, 7);
    assert.equal(summary.openCount, 7, "the other business's deal is not counted");
    assert.equal(summary.openAmount, 21000, "the other business's 88,888 is not counted");
    assert.equal(
      cards.some((card) => card.id === ids.closedInOpenStage),
      false,
      "a closed deal is left out even while its stage is open",
    );
  });

  test("the header line totals open value and open deals in the business currency", async () => {
    const { summary } = await board();
    assert.equal(summary.band, "$21,000 across 7 open deals");
    assert.equal(bandSentence(8, 120000, "PHP"), "₱120,000 across 8 open deals");
    assert.equal(bandSentence(1, 5000, "USD"), "$5,000 across 1 open deal");
    const html = renderToStaticMarkup(createElement(PipelineValueHeader, { summary }));
    assert.match(html, /\$21,000 across 7 open deals/);
    assert.ok(html.includes(BOARD_NO_VALUE_NOTE));
    assert.match(html, /text-xs text-muted/);
  });

  test("each open stage header shows its sum and deal count, with zero shown plainly", async () => {
    const { summary } = await board();
    const first = summary.columns.find((row) => row.id === stagesA[0].id);
    const second = summary.columns.find((row) => row.id === stagesA[1].id);
    const third = summary.columns.find((row) => row.id === stagesA[2].id);
    assert.equal(first.count, 2);
    assert.equal(first.amount, 7000);
    assert.equal(first.summary, "2 deals · $7,000");
    assert.equal(second.count, 2);
    assert.equal(second.amount, 0);
    assert.equal(second.summary, "2 deals · $0");
    assert.equal(third.count, 3);
    assert.equal(third.amount, 14000);
    assert.equal(third.summary, "3 deals · $14,000");

    const html = renderToStaticMarkup(
      createElement(PipelineStageHeading, {
        stageName: first.name,
        summary: first.summary,
      }),
    );
    assert.ok(html.includes(first.name));
    assert.ok(html.includes("2 deals · $7,000"));
    assert.match(html, /mt-0\.5 text-xs tabular-nums text-muted/);
  });

  test("a deal with no value is counted in the count but not in the money", async () => {
    const { summary } = await board();
    assert.equal(summary.openCount, 7, "the closed deal in an open stage is not open");
    assert.equal(summary.openAmount, 21000, "5000 + 2000 + 3000 + 4000 + 7000");
    assert.equal(summary.noValueNote, BOARD_NO_VALUE_NOTE);
    const column = summary.columns.find((row) => row.id === stagesA[1].id);
    assert.equal(column.count, 2, "the deal with no value and the one in euros");
    assert.equal(column.amount, 0, "neither adds money");
    assert.equal(column.summary, "2 deals · $0");
  });

  test("no open deals shows the plain line and no value note", async () => {
    const empty = boardSummary([], stagesA, { today: TODAY, currency: "USD", now: NOW });
    assert.equal(empty.openCount, 0);
    assert.equal(empty.openAmount, 0);
    assert.equal(empty.band, "No open deals yet.");
    assert.equal(empty.noValueNote, null);
    assert.equal(empty.columns.every((row) => row.summary === "0 deals · $0"), true);
    const html = renderToStaticMarkup(createElement(PipelineValueHeader, { summary: empty }));
    assert.ok(html.includes("No open deals yet."));
    assert.equal(html.includes(BOARD_NO_VALUE_NOTE), false);
  });

  test("the seven-day block lists only open deals with no next step", async () => {
    const { summary } = await board();
    assert.deepEqual(summary.closing.map((row) => row.id), [ids.noValue, ids.closesSoon]);
    assert.equal(
      summary.closing.some((row) => row.id === ids.hasNextStep),
      false,
      "a deal with a next step stays off the block",
    );
    assert.equal(summary.closing[0].href, `/pipeline/${ids.noValue}`);
    assert.equal(summary.closing[0].note, "Closes 16 Dec, no next step");
  });

  test("a deal quiet for thirteen days is not in the quiet block and one quiet for fourteen is", async () => {
    const { summary } = await board();
    assert.deepEqual(summary.quiet.map((row) => row.id), [ids.quiet14]);
    assert.equal(summary.quiet[0].note, "Quiet for 14 days");
    assert.equal(
      summary.quiet.some((row) => row.id === ids.quiet13),
      false,
      "thirteen days is not fourteen",
    );
  });

  test("a stage with no card shows its zero sum, count and empty sentence", async () => {
    const { summary } = await board();
    const empty = summary.columns.find((row) => row.name === emptyStageName);
    assert.equal(empty.count, 0);
    assert.equal(empty.amount, 0);
    assert.equal(empty.summary, "0 deals · $0");
    assert.equal(empty.emptySentence, stageEmptySentence());
    assert.equal(empty.emptySentence, "No deals in this stage yet.");
  });

  test("a lost deal is not counted in the open money", async () => {
    const before = await board();
    assert.ok(before.summary.openCount === 7);

    const closed = await clientA.rpc("close_lead", {
      p_contact_id: excludedContact,
      p_state: "lost",
      p_reason: "Price",
      p_later_until: null,
    });
    assert.equal(closed.error, null, String(closed.error));

    const { summary } = await board();
    assert.equal(summary.openCount, 6, "the lost deal left the board");
    assert.equal(summary.openAmount, 14000, "7000 left the open money");
    assert.equal(summary.band, "$14,000 across 6 open deals");
    assert.equal(BOARD_EMPTY.band, "No open deals yet.");
  });
}
