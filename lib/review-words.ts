/**
 * The review copy and the link check, with no database call, so the public form
 * and the settings card print the same sentences the server does.
 */

export const REVIEW_FORM = {
  used: "This review link has already been used.",
  unknown: "This review link is not valid. Ask the business to send a new one.",
  thanks: "Thank you. Your review has been saved.",
  failed: "Your review was not saved. Try again.",
  badRating: "Choose a star rating from 1 to 5.",
  badName: "Add the name to show with your review.",
} as const;

export const REVIEW_SETTINGS = {
  // Said plainly, because the app cannot read or post a Google review.
  googleLine: "Reviews left on Google stay on Google. This app does not read them.",
  badLink: "Type the full Google review link. It must start with https:// and a real domain.",
} as const;

export const REVIEW_RECEIVED_EMPTY = "No review has come back yet.";

export type ReviewMode = "ours" | "google";

export function ratingWords(rating: number): string {
  return `${rating} out of 5`;
}

/** A review with no words is a real review: the stars are the whole answer. */
export function reviewBodyWords(body: string | null): string {
  return body && body.trim() ? body : "Only stars, no words.";
}

/** A Google link needs https and a real domain, so the mail never carries a guess. */
export function validGoogleReviewLink(value: string): boolean {
  const typed = value.trim();
  if (!typed || /\s/.test(typed)) return false;
  try {
    const url = new URL(typed);
    return url.protocol === "https:" && url.hostname.includes(".") && url.hostname.length >= 4;
  } catch {
    return false;
  }
}
