"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { StartProjectButton } from "@/components/client/projects/StartProjectButton";
import { useToast } from "@/components/shared/useToast";
import { winLeadsAction } from "@/app/(client)/leads/actions";
import { LEAD_QUOTE } from "@/lib/leads";
import { TOAST_COPY, toastNotSaved } from "@/lib/toast";

/**
 * Where the lead's one quote stands, and the two presses that follow an
 * accepted quote. Nothing here moves a stage by itself: Mark won calls the same
 * action the header uses, and the project press is the quote page's own button.
 */
export function LeadQuoteCard({
  sentence,
  accepted,
  quoteId,
  quoteNumber,
  quoteTitle,
  projectId,
  lead,
}: {
  sentence: string;
  accepted: boolean;
  quoteId: string;
  quoteNumber: string;
  quoteTitle: string;
  projectId: string | null;
  lead: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    companyId: string | null;
    companyName: string | null;
  };
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);

  async function markWon() {
    setPending(true);
    try {
      const result = await winLeadsAction([
        {
          id: lead.id,
          companyId: lead.companyId,
          companyName: lead.companyName,
          phone: lead.phone,
          email: lead.email,
        },
      ]);
      if (result.error) {
        toast.show(toastNotSaved(markWon));
        return;
      }
      toast.show(TOAST_COPY.leadWon(lead.name, lead.companyName));
      router.push("/leads?tab=won");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader title={LEAD_QUOTE.cardTitle} />
      <CardBody className="space-y-3 border-t border-hairline">
        <p className={accepted ? "text-sm text-ink" : "text-sm text-muted"}>{sentence}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button href={`/quotes/${quoteId}`} size="sm" variant="secondary" className="min-h-11">
            {LEAD_QUOTE.open}
          </Button>
          {accepted ? (
            <Button
              type="button"
              size="sm"
              variant="primary"
              className="min-h-11"
              disabled={pending}
              isLoading={pending}
              onClick={() => void markWon()}
            >
              {LEAD_QUOTE.accepted}
            </Button>
          ) : null}
          {accepted && !projectId ? (
            <StartProjectButton
              quoteId={quoteId}
              quoteNumber={quoteNumber}
              defaultName={quoteTitle}
              pressLabel={LEAD_QUOTE.startProject}
            />
          ) : null}
        </div>
        {projectId ? (
          <Button href={`/projects/${projectId}`} size="sm" variant="ghost" className="min-h-11">
            Open the project
          </Button>
        ) : null}
      </CardBody>
    </Card>
  );
}
