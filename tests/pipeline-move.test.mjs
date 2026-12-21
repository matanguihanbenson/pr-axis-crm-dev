import { mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
mock.module("@/lib/supabase/admin", () => ({ getAdminSupabase: () => null }));
mock.module("@/lib/auth/modules", () => ({ requireFeatureEnabled: async () => {} }));
mock.module("@/lib/auth/roles", () => ({ can: () => true }));
mock.module("@/lib/automations-hooks", () => ({ fireAutomationTrigger: async () => ({ ok: true }) }));
mock.module("@/lib/errors/log", () => ({
  logHealthEvent: async () => null,
  logAuditFailure: async () => {},
  failAction: async (_error, _context, fallback) =>
    fallback ?? "The change was not saved. Try again.",
}));

const ID = {
  dealA: "11111111-1111-4111-8111-111111111111",
  dealForeign: "22222222-2222-4222-8222-222222222222",
  stageA: "33333333-3333-4333-8333-333333333333",
  stageB: "44444444-4444-4444-8444-444444444444",
  stageOther: "55555555-5555-4555-8555-555555555555",
  stageClosed: "66666666-6666-4666-8666-666666666666",
  stageForeign: "77777777-7777-4777-8777-777777777777",
};

let dealRows = new Map();
let stageRows = new Map();
let savedDeal = null;
const moveCalls = [];
const activityCalls = [];

const fakeSupabase = {
  from(table) {
    const filters = {};
    const builder = {
      select() {
        return builder;
      },
      eq(column, value) {
        filters[column] = value;
        return builder;
      },
      async maybeSingle() {
        const rows = table === "opportunities" ? dealRows : stageRows;
        const row = rows.get(filters.id);
        if (!row) return { data: null, error: null };
        if (filters.tenant_id && row.tenant_id !== filters.tenant_id) {
          return { data: null, error: null };
        }
        return { data: row, error: null };
      },
    };
    return builder;
  },
};

mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => fakeSupabase,
}));
mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => ({
    ok: true,
    data: {
      userId: "user-a",
      email: "owner@example.test",
      profile: { id: "user-a", role: "client_admin" },
      tenant: { id: "biz-a", timezone: "UTC", work_word: "visit" },
      role: "client_admin",
      businesses: [],
    },
  }),
}));
mock.module("@/lib/db/activity", () => ({
  recordActivity: async (input) => {
    activityCalls.push(input);
    return { ok: true };
  },
  userActor: () => ({ id: "user-a", name: "Owner" }),
}));
mock.module("@/lib/db/opportunities", () => ({
  createOpportunity: async () => ({ ok: false, error: new Error("unused") }),
  listOpportunityCards: async () => ({ ok: true, data: [] }),
  updateOpportunity: async () => ({ ok: false, error: new Error("unused") }),
  moveOpportunity: async (_supabase, tenantId, opportunityId, stageId) => {
    moveCalls.push({ tenantId, opportunityId, stageId });
    return { ok: true, data: { ...savedDeal, id: opportunityId, stage_id: stageId } };
  },
}));

const { moveOpportunityAction } = await import("@/app/(client)/pipeline/actions");
const {
  DEAL_MOVE_COPY,
  applyDealMove,
  moveStageChoices,
  optimisticDealMove,
  restoreDealMove,
} = await import("@/lib/pipeline-move");
const { boardSummary } = await import("@/lib/db/opportunities-board");

function resetActionData() {
  dealRows = new Map([
    [ID.dealA, { id: ID.dealA, tenant_id: "biz-a", pipeline_id: "pipe-a", title: "Kitchen job" }],
  ]);
  stageRows = new Map([
    [ID.stageA, { id: ID.stageA, tenant_id: "biz-a", pipeline_id: "pipe-a", is_won: false, is_lost: false }],
    [ID.stageB, { id: ID.stageB, tenant_id: "biz-a", pipeline_id: "pipe-a", is_won: false, is_lost: false }],
    [ID.stageOther, { id: ID.stageOther, tenant_id: "biz-a", pipeline_id: "pipe-b", is_won: false, is_lost: false }],
    [ID.stageClosed, { id: ID.stageClosed, tenant_id: "biz-a", pipeline_id: "pipe-a", is_won: true, is_lost: false }],
    [ID.stageForeign, { id: ID.stageForeign, tenant_id: "biz-b", pipeline_id: "pipe-a", is_won: false, is_lost: false }],
  ]);
  savedDeal = {
    id: ID.dealA,
    tenant_id: "biz-a",
    pipeline_id: "pipe-a",
    stage_id: ID.stageB,
    contact_id: "contact-a",
    title: "Kitchen job",
  };
  moveCalls.length = 0;
  activityCalls.length = 0;
}

test("the move action refuses a foreign deal, a foreign stage, another pipeline's stage and a closed stage", async () => {
  resetActionData();

  const foreignDeal = await moveOpportunityAction(ID.dealForeign, ID.stageB);
  assert.equal(foreignDeal.error, DEAL_MOVE_COPY.foreignDeal);
  assert.equal(foreignDeal.deal, undefined);
  assert.equal(moveCalls.length, 0, "a foreign deal never reaches the write");

  const foreignStage = await moveOpportunityAction(ID.dealA, ID.stageForeign);
  assert.equal(foreignStage.error, DEAL_MOVE_COPY.foreignStage);
  assert.equal(foreignStage.deal, undefined);
  assert.equal(moveCalls.length, 0, "a foreign stage never reaches the write");

  const otherPipeline = await moveOpportunityAction(ID.dealA, ID.stageOther);
  assert.equal(otherPipeline.error, DEAL_MOVE_COPY.otherPipeline);
  assert.equal(moveCalls.length, 0, "a cross-pipeline move never reaches the write");

  const closedStage = await moveOpportunityAction(ID.dealA, ID.stageClosed);
  assert.equal(closedStage.error, DEAL_MOVE_COPY.closedStage);
  assert.equal(moveCalls.length, 0, "a closed stage never reaches the move write");
  assert.equal(activityCalls.length, 0, "a refused move records no activity");
});

test("a valid move returns the saved row and records one deal.updated activity row", async () => {
  resetActionData();

  const result = await moveOpportunityAction(ID.dealA, ID.stageB);
  assert.equal(result.error, null);
  assert.equal(result.deal?.id, ID.dealA);
  assert.equal(result.deal?.stage_id, ID.stageB);
  assert.equal(result.deal?.title, "Kitchen job");
  assert.deepEqual(moveCalls, [
    { tenantId: "biz-a", opportunityId: ID.dealA, stageId: ID.stageB },
  ]);
  assert.equal(activityCalls.length, 1);
  assert.equal(activityCalls[0].action, "deal.updated");
  assert.equal(activityCalls[0].targetType, "deal");
  assert.equal(activityCalls[0].targetLabel, "Kitchen job");
  assert.equal(activityCalls[0].tenantId, "biz-a");
});

const STAGES = [
  { id: "stage-a", name: "New lead", is_won: false, is_lost: false },
  { id: "stage-b", name: "Booked", is_won: false, is_lost: false },
  { id: "stage-won", name: "Won", is_won: true, is_lost: false },
  { id: "stage-lost", name: "Lost", is_won: false, is_lost: true },
];

const BOARD_OPTIONS = { today: "2026-12-14", currency: "USD" };

function makeCard(id, stage_id, value_amount) {
  return {
    id,
    tenant_id: "biz-a",
    pipeline_id: "pipe-a",
    stage_id,
    contact_id: `contact-${id}`,
    title: `Deal ${id}`,
    value_amount,
    value_currency_code: value_amount == null ? null : "USD",
    value_original_amount: null,
    value_original_currency: null,
    value_exchange_rate: null,
    value_rate_source: null,
    value_converted_at: null,
    next_action: "Call back",
    action_due: null,
    action_owner: null,
    last_follow_up_outcome: null,
    tags: [],
    expected_close_date: null,
    notes: null,
    position: 0,
    closed_at: null,
    archived_at: null,
    deleted_at: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    contact: {
      id: `contact-${id}`,
      name: `Person ${id}`,
      phone: null,
      email: null,
      source: "manual",
      last_activity_at: "2026-12-10T00:00:00Z",
      replied: false,
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
      deleted_at: null,
      company: null,
    },
    message_count: 0,
    next_appointment: null,
  };
}

test("the board updates its counts and money from the server's saved row", () => {
  const cardA = makeCard("deal-a", "stage-a", 5000);
  const cardB = makeCard("deal-b", "stage-b", 3000);
  const cards = [cardA, cardB];
  const { contact, message_count, next_appointment, ...opportunity } = cardA;
  assert.ok(contact && message_count === 0 && next_appointment === null);
  const saved = {
    ...opportunity,
    stage_id: "stage-b",
    value_amount: 6500,
    updated_at: "2026-12-21T12:00:00.000Z",
  };

  const before = boardSummary(cards, STAGES, BOARD_OPTIONS);
  assert.equal(before.columns.find((column) => column.id === "stage-a")?.summary, "1 deal · $5,000");
  assert.equal(before.columns.find((column) => column.id === "stage-b")?.summary, "1 deal · $3,000");

  const moved = applyDealMove(cards, saved);
  const movedCard = moved.find((card) => card.id === "deal-a");
  assert.equal(movedCard?.stage_id, "stage-b");
  assert.equal(movedCard?.value_amount, 6500);
  assert.equal(movedCard?.contact, cardA.contact, "the card keeps its contact facts");

  const after = boardSummary(moved, STAGES, BOARD_OPTIONS);
  assert.equal(after.columns.find((column) => column.id === "stage-a")?.summary, "0 deals · $0");
  assert.equal(after.columns.find((column) => column.id === "stage-b")?.summary, "2 deals · $9,500");
  assert.equal(after.band, "$9,500 across 2 open deals");
});

test("a failed move restores the previous column and the previous counts and money", () => {
  const cardA = makeCard("deal-a", "stage-a", 5000);
  const cardB = makeCard("deal-b", "stage-b", 3000);
  const cards = [cardA, cardB];
  const before = boardSummary(cards, STAGES, BOARD_OPTIONS);

  const optimistic = optimisticDealMove(cards, { "deal-a": "stage-b" });
  const during = boardSummary(optimistic, STAGES, BOARD_OPTIONS);
  assert.equal(during.columns.find((column) => column.id === "stage-a")?.count, 0);
  assert.equal(during.columns.find((column) => column.id === "stage-b")?.summary, "2 deals · $8,000");

  const restored = restoreDealMove(optimistic, cardA);
  assert.equal(restored.find((card) => card.id === "deal-a")?.stage_id, "stage-a");
  assert.deepEqual(boardSummary(restored, STAGES, BOARD_OPTIONS), before);
  assert.deepEqual(optimisticDealMove(cards, {}), cards, "clearing the pending move keeps the old board");
});

test("the keyboard Move to stage menu lists every stage", () => {
  const choices = moveStageChoices(STAGES, "stage-a", { canClose: true });
  assert.deepEqual(choices.map((choice) => choice.label), STAGES.map((stage) => stage.name));
  assert.equal(choices.length, STAGES.length);
  assert.equal(choices.find((choice) => choice.id === "stage-a")?.disabled, true);
  assert.equal(choices.find((choice) => choice.id === "stage-b")?.disabled, false);
  assert.equal(choices.find((choice) => choice.id === "stage-b")?.closes, null);
  assert.equal(choices.find((choice) => choice.id === "stage-won")?.closes, "won");
  assert.equal(choices.find((choice) => choice.id === "stage-lost")?.closes, "lost");

  const withoutClose = moveStageChoices(STAGES, "stage-a", { canClose: false });
  assert.equal(withoutClose.length, STAGES.length);
  assert.equal(withoutClose.find((choice) => choice.id === "stage-won")?.disabled, true);
  assert.equal(withoutClose.find((choice) => choice.id === "stage-b")?.disabled, false);
});
