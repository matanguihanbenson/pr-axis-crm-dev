"use client";

import { useState, useTransition } from "react";
import { voteGuideAction } from "@/app/(client)/support/actions";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function GuideVoteCard({
  slug,
  initialVote,
}: {
  slug: string;
  /** The vote this user already gave, so a reload shows it instead of asking again. */
  initialVote: boolean | null;
}) {
  const toast = useToast();
  const [vote, setVote] = useState<boolean | null>(initialVote);
  const [editing, setEditing] = useState(initialVote === null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function choose(helpful: boolean) {
    startTransition(async () => {
      setError(null);
      const result = await voteGuideAction(slug, helpful);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("record your vote", result.error));
        return;
      }
      setVote(helpful);
      setEditing(false);
      toast.show(TOAST_COPY.guideVoteThanks());
    });
  }

  return (
    <Card>
      <CardBody className="space-y-3">
        <p className="text-sm font-semibold text-ink">Was this helpful?</p>

        {editing ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={pending} onClick={() => choose(true)}>
              Yes
            </Button>
            <Button variant="secondary" disabled={pending} onClick={() => choose(false)}>
              No
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-ink">Thanks for your feedback.</p>
            <Badge tone={vote ? "ok" : "neutral"}>{vote ? "Yes" : "No"}</Badge>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setEditing(true)}>
              Change
            </Button>
          </div>
        )}

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
