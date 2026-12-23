import { beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "198.18.80.1" }),
}));
mock.module("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

let abuseDecision = { ok: true };
let answerResult = { ok: true, data: "saved" };
let acceptResult = { ok: true, data: "saved" };
let quoteLookup = { id: "quote-1", tenant_id: "tenant-a", number: "Q-100", title: "Fix the door" };
const abuseCalls = [];
const answerCalls = [];
const acceptCalls = [];
const activityCalls = [];
const quoteQueries = [];
let adminCalls = 0;

const admin = {
  from(table) {
    adminCalls += 1;
    assert.equal(table, "quotes");
    const query = { table, select: "", filters: [] };
    quoteQueries.push(query);
    return {
      select(columns) {
        query.select = columns;
        return this;
      },
      eq(column, value) {
        query.filters.push([column, value]);
        return this;
      },
      async maybeSingle() {
        return { data: quoteLookup, error: null };
      },
    };
  },
};

mock.module("@/lib/security/public-abuse", () => ({
  enforcePublicAbuseLimit: async (kind, ip) => {
    abuseCalls.push({ kind, ip });
    return abuseDecision;
  },
}));
const actualActivity = await import("@/lib/db/activity");
mock.module("@/lib/db/activity", () => ({
  ...actualActivity,
  CLIENT_LINK_ACTOR: { userId: null, name: "Client link" },
  recordActivity: async (input) => {
    activityCalls.push(input);
  },
}));
const actualQuoteLinks = await import("@/lib/db/quote-links");
mock.module("@/lib/db/quote-links", () => ({
  ...actualQuoteLinks,
  answerQuoteByToken: async (client, token, answer) => {
    answerCalls.push({ token, answer });
    return answerResult;
  },
  acceptQuoteByToken: async (client, token, input) => {
    acceptCalls.push({ token, ...input });
    return acceptResult;
  },
}));
mock.module("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => admin,
}));

const { answerQuoteAction } = await import("@/app/q/[token]/actions");
const { QuoteAnswerPanel } = await import("@/components/quote/QuoteAnswerPanel");
const { QUOTE_CUSTOMER } = await import("@/lib/quotes-words");
const { PUBLIC_ABUSE_LIMITS } = await import("@/lib/security/public-limits");
const { activitySentence } = await import("@/lib/activity");

const SIGNATURE = `data:image/png;base64,${"A".repeat(64)}`;
const DETAILS = { signerName: "Ana Cruz", signatureImage: SIGNATURE };

beforeEach(() => {
  abuseDecision = { ok: true };
  answerResult = { ok: true, data: "saved" };
  acceptResult = { ok: true, data: "saved" };
  quoteLookup = { id: "quote-1", tenant_id: "tenant-a", number: "Q-100", title: "Fix the door" };
  abuseCalls.length = 0;
  answerCalls.length = 0;
  acceptCalls.length = 0;
  activityCalls.length = 0;
  quoteQueries.length = 0;
  adminCalls = 0;
});

test("the answer action is rate limited before any token or database work", async () => {
  abuseDecision = {
    ok: false,
    error: "You are doing that too quickly. Try again in 10 minutes.",
    retryAfterSeconds: 600,
  };
  const result = await answerQuoteAction("a".repeat(48), "accepted");
  assert.equal(result.saved, null);
  assert.equal(result.error, abuseDecision.error);
  assert.equal(abuseCalls.length, 1);
  assert.equal(abuseCalls[0].kind, "quoteAnswer");
  assert.equal(abuseCalls[0].ip, "198.18.80.1");
  assert.equal(answerCalls.length, 0, "a limited request never checks or writes the quote");
  assert.equal(adminCalls, 0);

  assert.equal(PUBLIC_ABUSE_LIMITS.quoteAnswer.scope, "public-quote-answer");
  assert.equal(PUBLIC_ABUSE_LIMITS.quoteAnswer.limit, 10);
  assert.equal(PUBLIC_ABUSE_LIMITS.quoteAnswer.windowSeconds, 600);
  const action = readFileSync("app/q/[token]/actions.ts", "utf8");
  const limitAt = action.indexOf('enforcePublicAbuseLimit("quoteAnswer"');
  const tokenAt = action.indexOf("answerQuoteByToken(admin, token");
  assert.ok(limitAt > 0 && tokenAt > limitAt, "the limit runs before the token write");
});

test("a wrong token cannot answer and writes no activity row", async () => {
  answerResult = { ok: true, data: "unknown" };
  const wrong = "0".repeat(48);
  const result = await answerQuoteAction(wrong, "declined");
  assert.equal(result.saved, null);
  assert.equal(result.error, QUOTE_CUSTOMER.invalid);
  assert.equal(answerCalls.length, 1);
  assert.equal(answerCalls[0].token, wrong);
  assert.equal(answerCalls[0].answer, "declined");
  assert.equal(activityCalls.length, 0);
  assert.equal(adminCalls, 0, "an unknown token never reads quote details for activity");

  const badAnswer = await answerQuoteAction(wrong, "paid");
  assert.equal(badAnswer.saved, null);
  assert.equal(badAnswer.error, QUOTE_CUSTOMER.invalid);
  assert.equal(answerCalls.length, 1, "a bad answer value never reaches the write");
});

test("a stale second answer is refused with a plain line and writes nothing", async () => {
  answerResult = { ok: true, data: "used" };
  const used = await answerQuoteAction("a".repeat(48), "declined");
  assert.equal(used.saved, null);
  assert.equal(used.error, QUOTE_CUSTOMER.used);
  assert.equal(used.error, "This quote has already been answered. Ask the business if you need a new one.");
  assert.equal(activityCalls.length, 0);
  assert.equal(adminCalls, 0);

  answerResult = { ok: true, data: "ended" };
  acceptResult = { ok: true, data: "ended" };
  const ended = await answerQuoteAction("a".repeat(48), "accepted", DETAILS);
  assert.equal(ended.saved, null);
  assert.equal(ended.error, QUOTE_CUSTOMER.endedAnswer);
  assert.equal(ended.error, "This quote has ended. Ask the business for a new one.");
  assert.equal(activityCalls.length, 0);
});

test("a saved answer writes one activity row for accept or decline and uses only the token", async () => {
  answerResult = { ok: true, data: "saved" };
  acceptResult = { ok: true, data: "saved" };
  const token = "a".repeat(48);
  const accepted = await answerQuoteAction(token, "accepted", DETAILS);
  assert.equal(accepted.error, null);
  assert.equal(accepted.saved, "accepted");
  assert.deepEqual(acceptCalls[0], {
    token,
    signerName: "Ana Cruz",
    signatureImage: SIGNATURE,
  });
  assert.equal(activityCalls.length, 1);
  assert.deepEqual(activityCalls[0], {
    tenantId: "tenant-a",
    actor: { userId: null, name: "Client link" },
    action: "quote.accepted",
    targetType: "quote",
    targetLabel: "Q-100",
    targetId: "quote-1",
  });
  assert.equal(quoteQueries.length, 1);
  assert.deepEqual(quoteQueries[0].filters, [["token", token]]);
  assert.ok(quoteQueries[0].select.includes("tenant_id"));
  assert.equal(quoteQueries[0].filters.some(([column]) => column === "id"), false);

  activityCalls.length = 0;
  answerResult = { ok: true, data: "saved" };
  const declined = await answerQuoteAction(token, "declined");
  assert.equal(declined.error, null);
  assert.equal(declined.saved, "declined");
  assert.equal(activityCalls.length, 1);
  assert.equal(activityCalls[0].action, "quote.declined");
  assert.equal(
    activitySentence({
      action: "quote.declined",
      actor: "Client link",
      targetType: "quote",
      targetLabel: "Q-100",
    }),
    "Client link declined quote Q-100.",
  );
});

test("accept refuses an empty name and an empty signature with one plain line each", async () => {
  const token = "a".repeat(48);
  const noName = await answerQuoteAction(token, "accepted", {
    signerName: "  ",
    signatureImage: SIGNATURE,
  });
  assert.equal(noName.saved, null);
  assert.equal(noName.error, QUOTE_CUSTOMER.nameRequired);
  assert.equal(noName.error, "Enter your full name to accept this quote.");
  assert.equal(acceptCalls.length, 0, "no write without a name");
  assert.equal(activityCalls.length, 0);

  const noSignature = await answerQuoteAction(token, "accepted", {
    signerName: "Ana Cruz",
    signatureImage: "",
  });
  assert.equal(noSignature.saved, null);
  assert.equal(noSignature.error, QUOTE_CUSTOMER.signatureRequired);
  assert.equal(noSignature.error, "Add your signature to accept this quote.");
  assert.equal(acceptCalls.length, 0, "no write without a signature");

  const noDetails = await answerQuoteAction(token, "accepted");
  assert.equal(noDetails.error, QUOTE_CUSTOMER.nameRequired);
  assert.equal(acceptCalls.length, 0);

  assert.equal(QUOTE_CUSTOMER.signedLine("Ana Cruz", "Dec 14, 2026"), "Signed by Ana Cruz on Dec 14, 2026");
});

test("the answer panel asks for a name and a signature before the accept question", () => {
  const sign = renderToStaticMarkup(
    createElement(QuoteAnswerPanel, {
      step: "sign",
      choice: "accepted",
      totalWords: "$120.00",
      signerName: "",
      error: null,
      onChoose: () => {},
      onSignerName: () => {},
      onSignature: () => {},
      onSign: () => {},
      onConfirm: () => {},
      onCancel: () => {},
    }),
  );
  assert.match(sign, /Your full name/);
  assert.match(sign, /Your signature/);
  assert.match(sign, /<canvas/);
  assert.match(sign, /Type my name instead/);
  assert.match(sign, /min-h-11/g, "the clear, continue and back targets are 44px");
  assert.match(sign, />Continue</);
  assert.match(sign, />Back</);
  assert.doesNotMatch(sign, /Accept this quote for/, "the accept question comes after the signature");
});

test("the answer panel shows two 44px buttons, then asks once before saving", () => {
  assert.equal(QUOTE_CUSTOMER.accept, "Accept this quote");
  assert.equal(QUOTE_CUSTOMER.decline, "Not this one");

  const initial = renderToStaticMarkup(
    createElement(QuoteAnswerPanel, {
      step: "choose",
      choice: null,
      totalWords: "$120.00",
      signerName: "",
      error: null,
      onChoose: () => {},
      onSignerName: () => {},
      onSignature: () => {},
      onSign: () => {},
      onConfirm: () => {},
      onCancel: () => {},
    }),
  );
  assert.match(initial, /Accept this quote/);
  assert.match(initial, /Not this one/);
  assert.equal((initial.match(/<button/g) ?? []).length, 2);
  assert.equal((initial.match(/min-h-11/g) ?? []).length >= 2, true, "both buttons are 44px targets");
  assert.equal(initial.includes("Accept this quote for"), false, "the first press does not save");

  const acceptConfirm = renderToStaticMarkup(
    createElement(QuoteAnswerPanel, {
      step: "confirm",
      choice: "accepted",
      totalWords: "$120.00",
      signerName: "Ana Cruz",
      error: null,
      onChoose: () => {},
      onSignerName: () => {},
      onSignature: () => {},
      onSign: () => {},
      onConfirm: () => {},
      onCancel: () => {},
    }),
  );
  assert.match(acceptConfirm, /Accept this quote for \$120\.00\?/);
  assert.match(acceptConfirm, />Yes</);
  assert.match(acceptConfirm, />No</);
  assert.equal((acceptConfirm.match(/<button/g) ?? []).length, 2);

  const declineConfirm = renderToStaticMarkup(
    createElement(QuoteAnswerPanel, {
      step: "confirm",
      choice: "declined",
      totalWords: "$120.00",
      signerName: "",
      error: null,
      onChoose: () => {},
      onSignerName: () => {},
      onSignature: () => {},
      onSign: () => {},
      onConfirm: () => {},
      onCancel: () => {},
    }),
  );
  assert.match(declineConfirm, /Decline this quote\?/);
  assert.match(declineConfirm, />Yes</);
  assert.match(declineConfirm, />No</);
});

test("the loading and success lines are exact, and a failure returns the buttons", () => {
  assert.equal(QUOTE_CUSTOMER.sending, "Sending your answer...");
  assert.equal(QUOTE_CUSTOMER.thanks("Business A"), "Thank you. Your answer is with Business A.");
  assert.equal(QUOTE_CUSTOMER.saveFailed, "Your answer was not saved. Try again.");

  const sending = renderToStaticMarkup(
    createElement(QuoteAnswerPanel, {
      step: "sending",
      choice: "accepted",
      totalWords: "$120.00",
      error: null,
      onChoose: () => {},
      onConfirm: () => {},
      onCancel: () => {},
    }),
  );
  assert.match(sending, /Sending your answer\.\.\./);
  assert.equal(sending.includes("<button"), false, "no button stays live while sending");

  const failed = renderToStaticMarkup(
    createElement(QuoteAnswerPanel, {
      step: "choose",
      choice: null,
      totalWords: "$120.00",
      error: QUOTE_CUSTOMER.saveFailed,
      onChoose: () => {},
      onConfirm: () => {},
      onCancel: () => {},
    }),
  );
  assert.match(failed, /Your answer was not saved\. Try again\./);
  assert.equal((failed.match(/<button/g) ?? []).length, 2, "the buttons come back after a failure");
  assert.match(failed, /Accept this quote/);
  assert.match(failed, /Not this one/);

  const answer = readFileSync("components/quote/QuoteAnswer.tsx", "utf8");
  assert.ok(answer.includes("answerQuoteAction(token, next)"));
  assert.ok(answer.includes('setStep("sending")'), "the loading state starts before the server call");
  assert.ok(answer.includes("setSaved(result.saved)"));
  assert.ok(answer.includes("QUOTE_CUSTOMER.thanks(businessName)"));
  assert.ok(answer.includes("QUOTE_CUSTOMER.saveFailed"));
  assert.ok(answer.includes("router.refresh()"), "the page reloads the quote status after an answer");
  assert.ok(answer.includes('if (state !== "open")'), "a used or ended quote shows no buttons");
  assert.ok(answer.includes("setError(result.error)"), "a stale refusal shows its plain line");

  const links = readFileSync("lib/db/quote-links.ts", "utf8");
  assert.ok(links.includes('triggerType: "quote_accepted"'), "the existing quote notification stays");
});
