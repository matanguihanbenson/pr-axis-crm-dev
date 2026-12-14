"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { submitReviewAction } from "@/app/review/[token]/actions";
import { REVIEW_FORM } from "@/lib/review-words";

const STARS = [1, 2, 3, 4, 5];

/**
 * Five tap targets, a short box for a few words, the name from our records and
 * one Send. A failure keeps every value on screen, so the person can try again
 * without retyping.
 */
export function ReviewForm({
  token,
  reviewerName,
}: {
  token: string;
  reviewerName: string;
}) {
  const [rating, setRating] = useState(0);
  const [name, setName] = useState(reviewerName);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (saved) {
    return (
      <p role="status" className="text-base text-ink">
        {REVIEW_FORM.thanks}
      </p>
    );
  }

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (rating < 1 || rating > 5) {
      setError(REVIEW_FORM.badRating);
      return;
    }
    setPending(true);
    try {
      const result = await submitReviewAction(token, {
        rating,
        name,
        body: body.trim() ? body : null,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setSaved(true);
    } catch {
      setError(REVIEW_FORM.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={send} className="space-y-5">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-ink">Your rating</legend>
        <div className="flex items-center gap-1">
          {STARS.map((value) => {
            const chosen = value <= rating;
            return (
              <button
                key={value}
                type="button"
                aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                aria-pressed={value === rating}
                onClick={() => setRating(value)}
                className="flex size-11 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <Star
                  aria-hidden
                  className={chosen ? "size-8 text-accent" : "size-8 text-muted"}
                  fill={chosen ? "currentColor" : "none"}
                />
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted">
          {rating === 0 ? "Tap a star to choose your rating." : `${rating} out of 5`}
        </p>
      </fieldset>

      <Input
        label="Your name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={120}
        required
      />

      <Textarea
        label="A few words"
        hint="Optional. 2,000 characters or fewer."
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={2000}
      />

      <div className="space-y-2">
        <Button type="submit" variant="primary" disabled={pending} className="min-h-11 w-full">
          {pending ? "Sending" : "Send"}
        </Button>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
