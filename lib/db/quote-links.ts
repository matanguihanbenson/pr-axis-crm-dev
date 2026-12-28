import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { fireAutomationTrigger } from "@/lib/automations-hooks";
import {
  lineTotalCents,
  quoteClosed,
  quoteView,
  type QuoteAnswerSource,
  type QuoteLineView,
  type QuoteStatus,
} from "@/lib/quotes-words";
import type { QuoteSheetState } from "@/lib/quote-sheet";
import { todayIn } from "./quotes";
import { query, type Result } from "./result";

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type LineRow = {
  id: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
  position: number;
};

function lineViews(rows: LineRow[] | null): QuoteLineView[] {
  return (rows ?? [])
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((line) => ({
      id: line.id,
      description: line.description,
      quantity: Number(line.quantity),
      unitPriceCents: line.unit_price_cents,
      position: line.position,
      lineTotalCents: lineTotalCents(Number(line.quantity), line.unit_price_cents),
    }));
}

export type QuoteSendRow = {
  id: string;
  number: string;
  title: string;
  status: QuoteStatus;
  validUntil: string | null;
  token: string | null;
  tokenUsedAt: string | null;
  answerSource: QuoteAnswerSource | null;
  contactId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  sentAt: string | null;
  lastChasedAt: string | null;
  updatedAt: string;
  totalCents: number;
  lines: QuoteLineView[];
};

type SendRowRaw = {
  id: string;
  number: string;
  title: string;
  status: QuoteStatus;
  valid_until: string | null;
  token: string | null;
  token_used_at: string | null;
  answer_source: QuoteAnswerSource | null;
  contact_id: string | null;
  sent_at: string | null;
  last_chased_at: string | null;
  updated_at: string;
  contact: { name: string; email: string | null } | { name: string; email: string | null }[] | null;
  lines: LineRow[] | null;
};

const SEND_SELECT =
  "id, number, title, status, valid_until, token, token_used_at, answer_source, contact_id, sent_at, last_chased_at, updated_at, contact:contacts(name, email), lines:quote_lines(id, description, quantity, unit_price_cents, position)";

/** The quote a send needs: the person's address and the money the mail names. */
export async function getQuoteForSend(
  admin: SupabaseClient,
  tenantId: string,
  id: string,
): Promise<Result<QuoteSendRow | null>> {
  const row = await query<SendRowRaw | null>(() =>
    admin
      .from("quotes")
      .select(SEND_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .maybeSingle<SendRowRaw>(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: true, data: null };

  const data = row.data;
  const lines = lineViews(data.lines);
  const person = one(data.contact);
  return {
    ok: true,
    data: {
      id: data.id,
      number: data.number,
      title: data.title,
      status: data.status,
      validUntil: data.valid_until,
      token: data.token,
      tokenUsedAt: data.token_used_at,
      answerSource: data.answer_source,
      contactId: data.contact_id,
      contactName: person?.name ?? null,
      contactEmail: person?.email ?? null,
      sentAt: data.sent_at,
      lastChasedAt: data.last_chased_at,
      updatedAt: data.updated_at,
      totalCents: lines.reduce((sum, line) => sum + line.lineTotalCents, 0),
      lines,
    },
  };
}

/**
 * Claim the send against the exact quote the caller read. The write refuses a
 * closed quote, a used token, or any change since the read, including a
 * customer's answer that landed between the read and this write.
 */
export type QuoteSendExpectation = {
  status: QuoteStatus;
  token: string | null;
  updatedAt: string;
};

export async function writeQuoteLink(
  admin: SupabaseClient,
  tenantId: string,
  id: string,
  token: string,
  now: Date,
  today: string = now.toISOString().slice(0, 10),
  expect?: QuoteSendExpectation,
): Promise<Result<boolean>> {
  return query<boolean>(async () => {
    const params: Record<string, unknown> = {
      p_tenant_id: tenantId,
      p_quote_id: id,
      p_token: token,
      p_now: now.toISOString(),
      p_today: today,
    };
    if (expect) {
      params.p_expected_updated_at = expect.updatedAt;
      params.p_expected_token = expect.token;
      params.p_expected_status = expect.status;
    }
    const { data, error } = await admin.rpc("write_quote_link", params);
    if (error) return { data: null, error };
    return { data: data === true, error: null };
  });
}

/** Whether the quote still has a link the customer can open. */
export async function quoteHasLiveLink(
  client: SupabaseClient,
  tenantId: string,
  id: string,
  today: string,
): Promise<Result<boolean>> {
  const row = await query<{
    status: QuoteStatus;
    valid_until: string | null;
    token: string | null;
    token_used_at: string | null;
    answer_source: QuoteAnswerSource | null;
  } | null>(() =>
    client
      .from("quotes")
      .select("status, valid_until, token, token_used_at, answer_source")
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row.ok) return row;
  const quote = row.data;
  if (!quote || !quote.token || quote.token_used_at) return { ok: true, data: false };
  return {
    ok: true,
    data: !quoteClosed(quote.status, quote.valid_until, today, quote.answer_source),
  };
}

/** The token a sent quote carries, held to its own business. */
export async function getQuoteLinkToken(
  client: SupabaseClient,
  tenantId: string,
  id: string,
): Promise<Result<string | null>> {
  const row = await query<{ token: string | null } | null>(() =>
    client
      .from("quotes")
      .select("token")
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row.ok) return row;
  return { ok: true, data: row.data?.token ?? null };
}

/** A failed send puts back every column the link write changed. */
export async function restoreQuoteBeforeSend(
  admin: SupabaseClient,
  tenantId: string,
  id: string,
  previous: {
    token: string | null;
    tokenUsedAt: string | null;
    status: QuoteStatus;
    sentAt: string | null;
    answerSource: QuoteAnswerSource | null;
  },
  writtenToken: string,
): Promise<void> {
  await admin
    .from("quotes")
    .update({
      token: previous.token,
      token_used_at: previous.tokenUsedAt,
      status: previous.status,
      sent_at: previous.sentAt,
      answer_source: previous.answerSource,
    })
    .eq("tenant_id", tenantId)
    .eq("id", id)
    .eq("token", writtenToken)
    .eq("status", "sent")
    .is("token_used_at", null);
}

export type QuoteSignature = {
  signerName: string;
  signatureImage: string;
  acceptedAt: string;
};

export type QuoteTokenView = {
  state: "open" | "used" | "ended" | "unknown";
  answer: QuoteSheetState;
  signature: QuoteSignature | null;
  number: string | null;
  title: string | null;
  businessName: string | null;
  logoUrl: string | null;
  currency: string | null;
  personName: string | null;
  validUntil: string | null;
  createdAt: string | null;
  decidedAt: string | null;
  timeZone: string | null;
  note: string | null;
  totalCents: number;
  lines: QuoteLineView[];
};

type TokenRow = {
  id: string;
  number: string;
  title: string;
  status: QuoteStatus;
  valid_until: string | null;
  sent_at: string | null;
  token_used_at: string | null;
  answer_source: QuoteAnswerSource | null;
  created_at: string;
  decided_at: string | null;
  note: string | null;
  tenant:
    | {
        business_name: string;
        logo_url: string | null;
        currency_code: string | null;
        timezone: string | null;
      }
    | {
        business_name: string;
        logo_url: string | null;
        currency_code: string | null;
        timezone: string | null;
      }[]
    | null;
  contact: { name: string } | { name: string }[] | null;
  signature:
    | { signer_name: string; signature_image: string; accepted_at: string }
    | Array<{ signer_name: string; signature_image: string; accepted_at: string }>
    | null;
  lines: LineRow[] | null;
};

const TOKEN_SELECT =
  "id, number, title, status, valid_until, sent_at, token_used_at, answer_source, created_at, decided_at, note, tenant:tenants(business_name, logo_url, currency_code, timezone), contact:contacts(name), signature:quote_signatures(signer_name, signature_image, accepted_at), lines:quote_lines(id, description, quantity, unit_price_cents, position)";

const EMPTY_VIEW: QuoteTokenView = {
  state: "unknown",
  answer: "open",
  signature: null,
  number: null,
  title: null,
  businessName: null,
  logoUrl: null,
  currency: null,
  personName: null,
  validUntil: null,
  createdAt: null,
  decidedAt: null,
  timeZone: null,
  note: null,
  totalCents: 0,
  lines: [],
};

function tokenView(row: TokenRow, today: string): QuoteTokenView {
  const answeredByCustomer =
    (row.status === "accepted" || row.status === "declined") &&
    Boolean(row.sent_at) &&
    Boolean(row.token_used_at) &&
    row.answer_source === "customer";
  const view = quoteView(row.status, row.valid_until, today, row.answer_source);
  const expired =
    (row.status === "sent" || row.status === "expired") &&
    Boolean(row.sent_at) &&
    !row.token_used_at &&
    view.expired;
  const open =
    row.status === "sent" &&
    Boolean(row.sent_at) &&
    !row.token_used_at &&
    !view.expired;

  let state: QuoteTokenView["state"];
  let answer: QuoteSheetState;
  if (answeredByCustomer && (row.status === "accepted" || row.status === "declined")) {
    state = "used";
    answer = row.status;
  } else if (expired) {
    state = "ended";
    answer = "expired";
  } else if (open) {
    state = "open";
    answer = "open";
  } else {
    return EMPTY_VIEW;
  }

  const lines = lineViews(row.lines);
  const business = one(row.tenant);
  const signature = one(row.signature);

  return {
    state,
    answer,
    signature: signature
      ? {
          signerName: signature.signer_name,
          signatureImage: signature.signature_image,
          acceptedAt: signature.accepted_at,
        }
      : null,
    number: row.number,
    title: row.title,
    businessName: business?.business_name ?? null,
    logoUrl: business?.logo_url ?? null,
    currency: business?.currency_code ?? null,
    personName: one(row.contact)?.name ?? null,
    validUntil: row.valid_until,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    timeZone: business?.timezone ?? null,
    note: row.note,
    totalCents: lines.reduce((sum, line) => sum + line.lineTotalCents, 0),
    lines,
  };
}

/**
 * What the customer's link shows. The read runs with the service role client,
 * because the page has no sign-in: the token itself is the whole permission. A
 * draft, an unsent closed quote, and a missing token all read as unknown; an
 * answered or expired quote stays readable without answer controls.
 */
export async function getQuoteByToken(
  admin: SupabaseClient,
  token: string,
  today?: string,
): Promise<Result<QuoteTokenView>> {
  const row = await query<TokenRow | null>(() =>
    admin
      .from("quotes")
      .select(TOKEN_SELECT)
      .eq("token", token)
      .is("deleted_at", null)
      .in("status", ["sent", "accepted", "declined", "expired"])
      .maybeSingle<TokenRow>(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: true, data: EMPTY_VIEW };
  const zone = one(row.data.tenant)?.timezone ?? "UTC";
  return { ok: true, data: tokenView(row.data, today ?? todayIn(zone)) };
}

export type QuoteAcceptResult =
  | "saved"
  | "used"
  | "unknown"
  | "ended"
  | "name_required"
  | "signature_required";

/**
 * The customer's acceptance with a name and a signature. One database function
 * checks the token, the open state and the end date, and writes the signature
 * and the accepted status together, so a saved acceptance never lacks its proof.
 */
export async function acceptQuoteByToken(
  admin: SupabaseClient,
  token: string,
  input: { signerName: string; signatureImage: string },
  today?: string,
  now: Date = new Date(),
): Promise<Result<QuoteAcceptResult>> {
  const day = today ?? now.toISOString().slice(0, 10);
  const saved = await query<Record<string, unknown>>(() =>
    admin.rpc("accept_quote_with_signature", {
      p_token: token,
      p_signer_name: input.signerName,
      p_signature_image: input.signatureImage,
      p_now: now.toISOString(),
      p_today: day,
    }),
  );
  if (!saved.ok) return saved;

  const state = saved.data.state;
  if (state === "saved") {
    const quoteId = typeof saved.data.quote_id === "string" ? saved.data.quote_id : null;
    const tenantId = typeof saved.data.tenant_id === "string" ? saved.data.tenant_id : null;
    const contactId = typeof saved.data.contact_id === "string" ? saved.data.contact_id : null;
    if (quoteId && tenantId && contactId) {
      await fireAutomationTrigger({
        tenantId,
        triggerType: "quote_accepted",
        sourceRecordId: quoteId,
        contactId,
      });
    }
    return { ok: true, data: "saved" };
  }
  if (
    state === "used" ||
    state === "unknown" ||
    state === "ended" ||
    state === "name_required" ||
    state === "signature_required"
  ) {
    return { ok: true, data: state };
  }
  return { ok: true, data: "unknown" };
}

export type QuoteAnswer = "accepted" | "declined";

/**
 * The one write the customer's press makes. The guard on token_used_at means a
 * second press, or a link sent before a resend, writes nothing.
 */
export async function answerQuoteByToken(
  admin: SupabaseClient,
  token: string,
  answer: QuoteAnswer,
  today?: string,
  now: Date = new Date(),
): Promise<Result<"saved" | "used" | "unknown" | "ended">> {
  const seen = await getQuoteByToken(admin, token, today);
  if (!seen.ok) return seen;
  if (seen.data.state === "unknown") return { ok: true, data: "unknown" };
  if (seen.data.state === "ended") return { ok: true, data: "ended" };
  if (seen.data.state === "used") return { ok: true, data: "used" };

  // The customer's press has no session, so this write runs with the service role
  // client, and the token plus its sent, unused state is the whole permission.
  const acceptedQuotes: Array<{ id: string; tenant_id: string; contact_id: string | null }> = [];
  const result = await query<"saved" | "used" | "unknown">(async () => {
    const { data, error } = await admin
      .from("quotes")
      .update({
        status: answer,
        decided_at: now.toISOString(),
        token_used_at: now.toISOString(),
        answer_source: "customer",
      })
      .eq("token", token)
      .eq("status", "sent")
      .is("token_used_at", null)
      .select("id, tenant_id, contact_id");
    if (error) return { data: null, error };
    const row = (data ?? [])[0] as
      | { id: string; tenant_id: string; contact_id: string | null }
      | undefined;
    if (data?.length === 1 && row) {
      acceptedQuotes.push(row);
      return { data: "saved", error: null };
    }
    return { data: "used", error: null };
  });
  const acceptedQuote = acceptedQuotes[0];
  if (result.ok && result.data === "saved" && answer === "accepted" && acceptedQuote?.contact_id) {
    await fireAutomationTrigger({
      tenantId: acceptedQuote.tenant_id,
      triggerType: "quote_accepted",
      sourceRecordId: acceptedQuote.id,
      contactId: acceptedQuote.contact_id,
    });
  }
  return result;
}
