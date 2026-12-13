import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardBody } from "@/components/ui/Card";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { HelpFrame } from "@/features/help/components/HelpFrame";
import { HelpPanel } from "@/features/help/components/HelpPanel";
import {
  ADMIN_SEARCH_ENTRIES,
  ADMIN_TOPICS,
  adminFirstArticleHref,
  buildAdminHelpTree,
} from "@/lib/admin-guides-content";

export const metadata: Metadata = { title: "Staff help" };

const ADMIN_TREE = buildAdminHelpTree();

export default function AdminHelpCentrePage() {
  return (
    <HelpFrame
      header={
        <PageHeader
          title="Staff help"
          description="Short answers for the staff screens. Each article gives the answer first, then the steps."
          info={
            <InfoPopover
              title="Staff help"
              label="Staff help"
              body="Short articles for the admin screens. Pick a topic on the left, or search for a word. Each article starts with its answer."
            />
          }
        />
      }
      panel={
        <HelpPanel
          tree={ADMIN_TREE}
          entries={ADMIN_SEARCH_ENTRIES}
          topics={ADMIN_TOPICS}
          topicHashPrefix="/admin/help"
        />
      }
    >
      <div className="max-w-[68ch]">
        <ul className="grid gap-3 sm:grid-cols-2">
          {ADMIN_TOPICS.filter((topic) => adminFirstArticleHref(topic.id)).map((topic) => (
            <li
              key={topic.id}
              id={`topic-${topic.id}`}
              className="scroll-mt-24 min-[56.25rem]:scroll-mt-[var(--help-bar)]"
            >
              <Link href={adminFirstArticleHref(topic.id) as string} className="block rounded-card">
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
      </div>
    </HelpFrame>
  );
}
