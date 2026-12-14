import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone, zonedTimeToUtc } from "@/lib/booking";
import { AppError, toAppError } from "@/lib/errors";
import {
  REVIEW_FORM,
  REVIEW_RECEIVED_EMPTY,
  REVIEW_SETTINGS,
  ratingWords,
  reviewBodyWords,
  validGoogleReviewLink,
  type ReviewMode,
} from "@/lib/review-words";
import { query, type Result } from "./result";

export type ReviewTab = "all" | "answered" | "waiting";

export const REVIEW_TABS: ReadonlyArray<{ value: ReviewTab; label: string }> = [
  { value: "all", label: "All" },
  { value: "answered", label: "Left a review" },
  { value: "waiting", label: "No review yet" },
];

/**
 * The app stores two review facts per person: the day the request went out and
 * whether a review came back. There is no rating, review text or reply column,
 * so this page never shows one and never guesses one.
 */
export type ReviewRequest = {
  id: string;
  name: string;
  href: string;
  company: string | null;
  askedAt: string;
  askedWords: string;
  answered: boolean;
};

export type ReviewCounts = {
  asked: number;
  answered: number;
  waiting: number;
  askedThisMonth: number;
};

export type ReturnedReview = {
  id: string;
  rating: number;
  ratingWords: string;
  reviewerName: string | null;
  body: string | null;
  bodyWords: string;
  arrivedAt: string;
};

export type ReviewsContent = {
  tab: ReviewTab;
  rows: ReviewRequest[];
  counts: ReviewCounts;
  summary: string;
  followUp: ReviewRequest[];
  received: ReturnedReview[];
};

export const REVIEW_EMPTY = {
  // The help article quotes this sentence, so it stays as the reader sees it.
  page: "No review requests yet.",
  answered: "No one has left a review yet.",
  waiting: "Everyone you asked has left a review.",
  followUp: "No one is waiting for an answer to a review request.",
  unasked: "Everyone you served has been asked for a review.",
} as const;

/** The words the ask button and its confirmation use. */
export function askAllLabel(count: number): string {
  return `Ask all ${count}`;
}

export function askAllQuestion(count: number): string {
  return `Ask ${count} ${count === 1 ? "person" : "people"} for a review?`;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "there";
}

/**
 * The email a customer gets. The business name and its own review link come
 * from the tenant; the sentence around them is app copy riv has not worded yet.
 */
export function reviewRequestSubject(businessName: string): string {
  return `A quick review for ${businessName}`;
}

export function reviewRequestBody(input: {
  firstName: string;
  businessName: string;
  reviewLink: string;
}): string {
  return [
    `Hi ${input.firstName},`,
    "",
    `Thank you for choosing ${input.businessName}. Would you leave a short review? It helps other people find us.`,
    "",
    input.reviewLink,
  ].join("\n");
}

export type UnaskedPerson = {
  id: string;
  name: string;
  email: string | null;
  href: string;
  jobDoneAt: string | null;
  jobDoneWords: string | null;
};

type ServedRow = { id: string; name: string; email: string | null };

/**
 * The people whose job is done and who were never asked. The job date is their
 * latest completed appointment, because no column stores the day a job closed.
 */
export async function listServedUnasked(
  supabase: SupabaseClient,
  tenantId: string,
  now = new Date(),
): Promise<Result<UnaskedPerson[]>> {
  const people = await query<ServedRow[]>(() =>
    supabase
      .from("contacts")
      .select("id, name, email")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("job_done", true)
      .is("review_link_sent_at", null)
      .order("name", { ascending: true })
      .limit(PAGE_ROWS),
  );
  if (!people.ok) return people;
  if (people.data.length === 0) return { ok: true, data: [] };

  const ids = people.data.map((row) => row.id);
  const done = await query<Array<{ contact_id: string; starts_at: string }>>(() =>
    supabase
      .from("appointments")
      .select("contact_id, starts_at")
      .eq("tenant_id", tenantId)
      .in("contact_id", ids)
      .eq("status", "completed")
      .order("starts_at", { ascending: false })
      .limit(PAGE_ROWS * 4),
  );
  if (!done.ok) return done;

  const jobDone = new Map<string, string>();
  for (const row of done.data) {
    if (!jobDone.has(row.contact_id)) jobDone.set(row.contact_id, row.starts_at);
  }

  return {
    ok: true,
    data: people.data.map((row) => {
      const at = jobDone.get(row.id) ?? null;
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        href: `/contacts/${row.id}`,
        jobDoneAt: at,
        jobDoneWords: at ? relativeWords(at, now) : null,
      };
    }),
  };
}

export type ReviewTarget = {
  id: string;
  name: string;
  email: string | null;
  jobDone: boolean;
  reviewLinkSentAt: string | null;
};

/** One person, held to this business, for the ask action. */
export async function getReviewTarget(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<ReviewTarget | null>> {
  const row = await query<{
    id: string;
    name: string;
    email: string | null;
    job_done: boolean;
    review_link_sent_at: string | null;
  } | null>(() =>
    supabase
      .from("contacts")
      .select("id, name, email, job_done, review_link_sent_at")
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .is("deleted_at", null)
      .maybeSingle(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: true, data: null };
  return {
    ok: true,
    data: {
      id: row.data.id,
      name: row.data.name,
      email: row.data.email,
      jobDone: row.data.job_done,
      reviewLinkSentAt: row.data.review_link_sent_at,
    },
  };
}

/**
 * The request date is written once. A second send finds the row already set, so
 * a race cannot overwrite the day the first request went out.
 */
export async function markReviewRequested(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  at: string,
): Promise<Result<boolean>> {
  return query<boolean>(async () => {
    const { data, error } = await supabase
      .from("contacts")
      .update({ review_link_sent_at: at })
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .is("review_link_sent_at", null)
      .select("id");
    if (error) return { data: null, error };
    return { data: (data ?? []).length === 1, error: null };
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_ROWS = 50;

/** "Today", "Yesterday", "12 days ago", from the day the request went out. */
export function relativeWords(iso: string, now: Date): string {
  const utcDay = (value: Date) =>
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
  const days = Math.round((utcDay(now) - utcDay(new Date(iso))) / DAY_MS);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

export function reviewSummary(counts: Pick<ReviewCounts, "answered" | "askedThisMonth" | "waiting">): string {
  const reviews = `${counts.answered} review${counts.answered === 1 ? "" : "s"}`;
  return `${reviews}, ${counts.askedThisMonth} asked this month, ${counts.waiting} waiting for an answer.`;
}

export function tabLabel(tab: ReviewTab, count: number): string {
  const label = REVIEW_TABS.find((entry) => entry.value === tab)?.label ?? "All";
  return `${label} (${count})`;
}

export function tabEmpty(tab: ReviewTab): string {
  if (tab === "answered") return REVIEW_EMPTY.answered;
  if (tab === "waiting") return REVIEW_EMPTY.waiting;
  return REVIEW_EMPTY.page;
}

type Row = {
  id: string;
  name: string;
  review_left: boolean;
  review_link_sent_at: string;
  company: { id: string; name: string } | { id: string; name: string }[] | null;
};

function toRow(row: Row, now: Date): ReviewRequest {
  const company = Array.isArray(row.company) ? (row.company[0] ?? null) : row.company;
  return {
    id: row.id,
    name: row.name,
    href: `/contacts/${row.id}`,
    company: company?.name ?? null,
    askedAt: row.review_link_sent_at,
    askedWords: relativeWords(row.review_link_sent_at, now),
    answered: row.review_left,
  };
}

function monthBounds(now: Date, timeZone: string): { start: Date; end: Date } {
  const month = dateInZone(now, timeZone).slice(0, 7);
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7));
  const next = index === 12 ? `${year + 1}-01` : `${year}-${String(index + 1).padStart(2, "0")}`;
  return {
    start: zonedTimeToUtc(`${month}-01`, "00:00", timeZone),
    end: zonedTimeToUtc(`${next}-01`, "00:00", timeZone),
  };
}

/**
 * Five reads for the whole page: the rows of the chosen tab, three counts taken
 * by the database, and the follow-up list oldest first. Every read names the
 * business, so another business's rows never appear.
 */
export async function getReviewsContent(
  supabase: SupabaseClient,
  tenantId: string,
  tab: ReviewTab,
  timeZone: string,
  now = new Date(),
): Promise<Result<ReviewsContent>> {
  const asked = () =>
    supabase
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .not("review_link_sent_at", "is", null);

  const { start, end } = monthBounds(now, timeZone);

  const [rows, askedCount, answeredCount, monthCount, followUp, received] = await Promise.all([
    query<Row[]>(() => {
      let request = supabase
        .from("contacts")
        .select("id, name, review_left, review_link_sent_at, company:companies(id, name)")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .not("review_link_sent_at", "is", null)
        .order("review_link_sent_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE_ROWS);
      if (tab === "answered") request = request.eq("review_left", true);
      if (tab === "waiting") request = request.eq("review_left", false);
      return request;
    }),
    query<number>(async () => {
      const { count, error } = await asked();
      return { data: error ? null : (count ?? 0), error };
    }),
    query<number>(async () => {
      const { count, error } = await asked().eq("review_left", true);
      return { data: error ? null : (count ?? 0), error };
    }),
    query<number>(async () => {
      const { count, error } = await asked()
        .gte("review_link_sent_at", start.toISOString())
        .lt("review_link_sent_at", end.toISOString());
      return { data: error ? null : (count ?? 0), error };
    }),
    query<Row[]>(() =>
      supabase
        .from("contacts")
        .select("id, name, review_left, review_link_sent_at, company:companies(id, name)")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .not("review_link_sent_at", "is", null)
        .eq("review_left", false)
        .order("review_link_sent_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(PAGE_ROWS),
    ),
    listReturnedReviews(supabase, tenantId),
  ]);

  if (!rows.ok) return rows;
  if (!askedCount.ok) return askedCount;
  if (!answeredCount.ok) return answeredCount;
  if (!monthCount.ok) return monthCount;
  if (!followUp.ok) return followUp;
  if (!received.ok) return received;

  const counts: ReviewCounts = {
    asked: askedCount.data,
    answered: answeredCount.data,
    waiting: askedCount.data - answeredCount.data,
    askedThisMonth: monthCount.data,
  };

  return {
    ok: true,
    data: {
      tab,
      rows: rows.data.map((row) => toRow(row, now)),
      counts,
      summary: reviewSummary(counts),
      followUp: followUp.data.map((row) => toRow(row, now)),
      received: received.data,
    },
  };
}

/**
 * The copy and the link check live in lib/review-words.ts, so the public form and
 * this reader say the same thing. They are passed on for the server callers that
 * already import this file.
 */
export {
  REVIEW_FORM,
  REVIEW_RECEIVED_EMPTY,
  REVIEW_SETTINGS,
  ratingWords,
  reviewBodyWords,
  validGoogleReviewLink,
};
export type { ReviewMode };

export type ReviewSettings = { mode: ReviewMode; link: string | null };

export type ReviewInvite =
  | { state: "open"; businessName: string; firstName: string; reviewerName: string }
  | { state: "used" }
  | { state: "unknown" };

export type ReviewSave =
  | { saved: true }
  | { saved: false; reason: "rating" | "name" | "used" | "unknown" };

export async function getReviewSettings(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<ReviewSettings>> {
  const row = await query<{ review_mode: ReviewMode | null; review_link: string | null } | null>(() =>
    client
      .from("tenants")
      .select("review_mode, review_link")
      .eq("id", tenantId)
      .maybeSingle<{ review_mode: ReviewMode | null; review_link: string | null }>(),
  );
  if (!row.ok) return row;
  return {
    ok: true,
    data: {
      mode: row.data?.review_mode === "google" ? "google" : "ours",
      link: row.data?.review_link ?? null,
    },
  };
}

export async function setReviewSettings(
  client: SupabaseClient,
  tenantId: string,
  input: { mode: ReviewMode; link: string | null },
): Promise<Result<{ saved: boolean; reason?: "link" }>> {
  const link = input.link?.trim() || null;
  if (input.mode === "google" && (!link || !validGoogleReviewLink(link))) {
    return { ok: true, data: { saved: false, reason: "link" } };
  }

  // The client can read its tenants row but not write it, so the write goes
  // through the function that checks the session's own business and role.
  const saved = await query<null>(async () => {
    const { error } = await client.rpc("set_review_settings", {
      p_tenant_id: tenantId,
      p_mode: input.mode,
      p_link: input.mode === "google" ? link : null,
    });
    return { data: null, error };
  });
  if (!saved.ok) {
    if (saved.error.message.includes("CRM_VALIDATION_FAILED")) {
      return { ok: true, data: { saved: false, reason: "link" } };
    }
    return saved;
  }
  return { ok: true, data: { saved: true } };
}

/**
 * One private token for one request. The token is the only key the public page
 * trusts, so it is read from the row and never from the person's own record.
 */
export async function openReviewRequest(
  admin: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<{ id: string; token: string }>> {
  const token = randomBytes(24).toString("hex");
  const row = await query<{ id: string; token: string } | null>(() =>
    admin
      .from("reviews")
      .insert({ tenant_id: tenantId, contact_id: contactId, token, source: "ours" })
      .select("id, token")
      .maybeSingle<{ id: string; token: string }>(),
  );
  if (!row.ok) return row;
  if (!row.data) {
    return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: { table: "reviews" } }) };
  }
  return { ok: true, data: row.data };
}

/** A request whose mail never left leaves no open token behind. */
export async function dropReviewRequest(
  admin: SupabaseClient,
  tenantId: string,
  reviewId: string,
): Promise<void> {
  await admin.from("reviews").delete().eq("tenant_id", tenantId).eq("id", reviewId);
}

type InviteRow = {
  token_used_at: string | null;
  contact: { name: string } | { name: string }[] | null;
  tenant: { business_name: string } | { business_name: string }[] | null;
};

/** One token, one request. Nothing but that request's own business is returned. */
export async function getReviewInvite(
  admin: SupabaseClient,
  token: string,
): Promise<Result<ReviewInvite>> {
  if (!/^[a-f0-9]{32,64}$/i.test(token)) return { ok: true, data: { state: "unknown" } };

  // A visitor has no session, so the service role reads the one row this token
  // names. The row carries its own business, which is what the page shows.
  const row = await query<InviteRow | null>(() =>
    admin
      .from("reviews")
      .select("token_used_at, contact:contacts(name), tenant:tenants(business_name)")
      .eq("token", token)
      .maybeSingle<InviteRow>(),
  );
  if (!row.ok) return row;
  if (!row.data) return { ok: true, data: { state: "unknown" } };
  if (row.data.token_used_at) return { ok: true, data: { state: "used" } };

  const contact = Array.isArray(row.data.contact) ? row.data.contact[0] : row.data.contact;
  const tenant = Array.isArray(row.data.tenant) ? row.data.tenant[0] : row.data.tenant;
  if (!contact || !tenant) return { ok: true, data: { state: "unknown" } };

  return {
    ok: true,
    data: {
      state: "open",
      businessName: tenant.business_name,
      firstName: firstName(contact.name),
      reviewerName: contact.name,
    },
  };
}

/**
 * The one write that saves a review. `token_used_at is null` in the same update
 * is what stops a second send: a second press matches no row and writes nothing.
 */
export async function savePublicReview(
  admin: SupabaseClient,
  token: string,
  input: { rating: number; name: string; body: string | null },
): Promise<Result<ReviewSave>> {
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    return { ok: true, data: { saved: false, reason: "rating" } };
  }
  const name = input.name.trim();
  if (!name || name.length > 120) return { ok: true, data: { saved: false, reason: "name" } };
  const body = input.body?.trim() ? input.body.trim().slice(0, 2000) : null;
  if (!/^[a-f0-9]{32,64}$/i.test(token)) return { ok: true, data: { saved: false, reason: "unknown" } };

  // A visitor has no session, so the service role writes the one row the token
  // names. The token is the credential, and the row says which business it is.
  const at = new Date().toISOString();
  const saved = await query<{ id: string; tenant_id: string; contact_id: string | null } | null>(() =>
    admin
      .from("reviews")
      .update({
        rating: input.rating,
        reviewer_name: name,
        body,
        arrived_at: at,
        token_used_at: at,
      })
      .eq("token", token)
      .is("token_used_at", null)
      .select("id, tenant_id, contact_id")
      .maybeSingle<{ id: string; tenant_id: string; contact_id: string | null }>(),
  );
  if (!saved.ok) return saved;
  if (!saved.data) {
    const used = await admin.from("reviews").select("id").eq("token", token).maybeSingle();
    if (used.error) return { ok: false, error: toAppError(used.error) };
    return { ok: true, data: { saved: false, reason: used.data ? "used" : "unknown" } };
  }

  if (saved.data.contact_id) {
    const marked = await query<null>(async () => {
      const { error } = await admin
        .from("contacts")
        .update({ review_left: true })
        .eq("tenant_id", saved.data!.tenant_id)
        .eq("id", saved.data!.contact_id!);
      return { data: null, error };
    });
    if (!marked.ok) return marked;
  }

  return { ok: true, data: { saved: true } };
}

/** What came back, newest first. A review with no words keeps its stars. */
export async function listReturnedReviews(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<ReturnedReview[]>> {
  const rows = await query<
    Array<{
      id: string;
      rating: number;
      reviewer_name: string | null;
      body: string | null;
      arrived_at: string;
    }>
  >(() =>
    client
      .from("reviews")
      .select("id, rating, reviewer_name, body, arrived_at")
      .eq("tenant_id", tenantId)
      .not("arrived_at", "is", null)
      .not("rating", "is", null)
      .order("arrived_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(PAGE_ROWS),
  );
  if (!rows.ok) return rows;

  return {
    ok: true,
    data: rows.data.map((row) => ({
      id: row.id,
      rating: row.rating,
      ratingWords: ratingWords(row.rating),
      reviewerName: row.reviewer_name,
      body: row.body,
      bodyWords: reviewBodyWords(row.body),
      arrivedAt: row.arrived_at,
    })),
  };
}
