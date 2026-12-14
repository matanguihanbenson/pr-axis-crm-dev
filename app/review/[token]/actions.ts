"use server";

import { z } from "zod";
import { REVIEW_FORM, savePublicReview } from "@/lib/db/reviews";
import { getAdminSupabase } from "@/lib/supabase/admin";

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  name: z.string().trim().min(1).max(120),
  body: z.string().max(2000).nullable(),
});

/**
 * The one write the public page has. The token is the whole credential, so it is
 * checked on the server and the row is saved once, by the same update that marks
 * the token used.
 */
export async function submitReviewAction(
  token: string,
  input: unknown,
): Promise<{ error: string | null }> {
  const admin = getAdminSupabase();
  if (!admin) return { error: REVIEW_FORM.failed };

  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "rating" ? REVIEW_FORM.badRating : REVIEW_FORM.badName };
  }

  const saved = await savePublicReview(admin, token, parsed.data);
  if (!saved.ok) return { error: REVIEW_FORM.failed };
  if (!saved.data.saved) {
    if (saved.data.reason === "rating") return { error: REVIEW_FORM.badRating };
    if (saved.data.reason === "name") return { error: REVIEW_FORM.badName };
    if (saved.data.reason === "used") return { error: REVIEW_FORM.used };
    return { error: REVIEW_FORM.unknown };
  }
  return { error: null };
}
