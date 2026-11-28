import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

import { TICKET_CATEGORIES, type TicketCategory } from "@/lib/tickets";

/** Guides use the ticket categories, so the eight live in one place. */
export type GuideCategory = TicketCategory;
export const GUIDE_CATEGORIES: readonly GuideCategory[] = TICKET_CATEGORIES;

export type Guide = {
  id: string;
  slug: string;
  title: string;
  category: GuideCategory;
  excerpt: string;
  body: string;
  order: number;
  status: "draft" | "published";
  published_at: string | null;
  updated_at: string;
};

const GUIDE_COLUMNS =
  "id, slug, title, category, excerpt, body, order, status, published_at, updated_at";

/**
 * Published guides only. RLS would return nothing else to a client, but the
 * editor reads through the same table and passes its own admin session, so
 * the filter is explicit rather than implied.
 */
export async function listPublishedGuides(
  supabase: SupabaseClient,
): Promise<Result<Guide[]>> {
  return query<Guide[]>(
    () =>
      supabase
        .from("guides")
        .select(GUIDE_COLUMNS)
        .eq("status", "published")
        .is("deleted_at", null)
        .returns<Guide[]>(),
    "CRM_GUIDE_NOT_FOUND",
  );
}

export async function getPublishedGuide(
  supabase: SupabaseClient,
  slug: string,
): Promise<Result<Guide | null>> {
  return query<Guide | null>(
    () =>
      supabase
        .from("guides")
        .select(GUIDE_COLUMNS)
        .eq("slug", slug)
        .eq("status", "published")
        .is("deleted_at", null)
        .maybeSingle<Guide>(),
    "CRM_GUIDE_NOT_FOUND",
  );
}

export type GuideViewSource = "help_centre" | "ticket_form" | "direct";

/**
 * The vote this user already gave, so a reload still shows it. RLS scopes the
 * read to the caller; the user filter keeps it explicit.
 */
export async function getGuideVote(
  supabase: SupabaseClient,
  slug: string,
  userId: string,
): Promise<Result<boolean | null>> {
  return query<boolean | null>(async () => {
    const { data, error } = await supabase
      .from("guide_votes")
      .select("helpful")
      .eq("guide_slug", slug)
      .eq("user_id", userId)
      .maybeSingle<{ helpful: boolean }>();

    return { data: data ? data.helpful : null, error };
  }, "CRM_GUIDE_NOT_FOUND");
}

/**
 * One row per user and guide: the unique key on (guide_slug, user_id) makes
 * this an upsert, so a changed vote replaces the old one instead of adding.
 */
export async function voteGuideHelpful(
  supabase: SupabaseClient,
  input: { slug: string; tenantId: string; userId: string; helpful: boolean },
): Promise<Result<null>> {
  return query<null>(
    () =>
      supabase.from("guide_votes").upsert(
        {
          guide_slug: input.slug,
          tenant_id: input.tenantId,
          user_id: input.userId,
          helpful: input.helpful,
        },
        { onConflict: "guide_slug,user_id" },
      ),
    "CRM_GUIDE_NOT_FOUND",
  );
}

/** A view is appended, never corrected, and feeds analytics only. */
export async function recordGuideView(
  supabase: SupabaseClient,
  input: {
    slug: string;
    tenantId: string;
    userId: string;
    source: GuideViewSource;
    sessionId: string | null;
  },
): Promise<Result<null>> {
  return query<null>(
    () =>
      supabase.from("guide_views").insert({
        guide_slug: input.slug,
        tenant_id: input.tenantId,
        user_id: input.userId,
        source: input.source,
        session_id: input.sessionId,
      }),
    "CRM_GUIDE_NOT_FOUND",
  );
}
