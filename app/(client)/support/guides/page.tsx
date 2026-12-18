import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardBody } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { HelpCentreSearch } from "@/features/help/components/HelpCentreSearch";
import { HelpFrame } from "@/features/help/components/HelpFrame";
import { TOPICS, firstArticleHref } from "@/lib/guides-content";

export const metadata: Metadata = { title: "Help centre" };

export default function HelpCentrePage() {
  return (
    <HelpFrame
      header={
        <PageHeader
          title="Help centre"
          description="Short answers for the job in front of you. Each article gives the answer first, then the steps."
          info={
            <InfoPopover
              title="Help centre"
              label="Help centre"
              body="Short articles for the job in front of you. Pick a topic on the left, or search for a word. Each article starts with its answer."
            />
          }
        />
      }
    >
      <HelpCentreSearch>
        <ul className="grid gap-3 sm:grid-cols-2">
          {TOPICS.filter((topic) => firstArticleHref(topic.id)).map((topic) => (
            <li
              key={topic.id}
              id={`topic-${topic.id}`}
              className="scroll-mt-24 min-[56.25rem]:scroll-mt-[var(--help-bar)]"
            >
              <Link href={firstArticleHref(topic.id) as string} className="block rounded-card">
                <Card className="h-full">
                  <CardBody className="space-y-1">
                    <h2 className="text-sm font-semibold text-ink">{topic.title}</h2>
                    <p className="text-xs text-muted">{topic.summary}</p>
                  </CardBody>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </HelpCentreSearch>
    </HelpFrame>
  );
}
