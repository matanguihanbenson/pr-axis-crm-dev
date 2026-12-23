import Link from "next/link";
import { Building2 } from "lucide-react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { ContactMethods } from "@/components/shared/ContactMethods";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type { Contact } from "@/lib/db/types";
import { sourceLabel, formatRelative } from "@/lib/utils/format";
import { info as coreInfo } from "@/features/core_crm/info";

export const CONTACT_HEADER_EMPTY = {
  company: "No company linked yet.",
  stage: "No open deal",
  owner: "No owner",
  tags: "No tag is set on this person.",
} as const;

export function ContactIdentityCard({
  contact,
  headingLevel = "h1",
  className,
  showName = true,
  showHeaderDetails = false,
  company = null,
  dealStage = null,
  dealOwner = null,
}: {
  contact: Contact;
  headingLevel?: "h1" | "h2";
  className?: string;
  /** Off where the page bar already carries the name as its title. */
  showName?: boolean;
  showHeaderDetails?: boolean;
  company?: { id: string; name: string } | null;
  dealStage?: string | null;
  dealOwner?: string | null;
}) {
  const Heading = headingLevel;
  const tags = contact.tags ?? [];

  return (
    <Card className={className}>
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <section className="flex min-w-0 items-center gap-3">
            <Avatar name={contact.name} alt="" size="lg" tooltip={false} />
            <header className="min-w-0">
              {showName && (
                <section className="flex min-w-0 items-center gap-2">
                  <Heading className="text-lg font-semibold wrap-anywhere text-ink">{contact.name}</Heading>
                  <InfoPopover title="Contact record" body={coreInfo.body} />
                </section>
              )}
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
                {sourceLabel(contact.source)} · {contact.last_activity_at ? `Last activity ${formatRelative(contact.last_activity_at)}` : "No activity"}
                {contact.deleted_at ? (
                  <Badge tone="warn">Deleted</Badge>
                ) : contact.archived_at ? (
                  <Badge tone="warn">Archived</Badge>
                ) : null}
              </p>
            </header>
          </section>
          <ContactMethods phone={contact.phone} email={contact.email} touchTargets={showHeaderDetails} />
        </div>
        {showHeaderDetails ? (
          <div className="flex flex-wrap items-start gap-x-6 gap-y-2 border-t border-hairline pt-3">
            <div className="min-w-0">
              <p className="text-xs text-muted">Company</p>
              {company ? (
                <Link
                  href={`/companies/${company.id}`}
                  className="inline-flex min-h-11 min-w-0 items-center gap-2 text-sm text-accent underline-offset-2 hover:underline"
                >
                  <Building2 className="size-4 shrink-0" aria-hidden />
                  <span className="wrap-anywhere">{company.name}</span>
                </Link>
              ) : (
                <p className="text-sm text-muted">{CONTACT_HEADER_EMPTY.company}</p>
              )}
            </div>
            {dealStage !== null ? (
              <div className="min-w-0">
                <p className="text-xs text-muted">Pipeline stage</p>
                <p className="text-sm text-ink">{dealStage}</p>
              </div>
            ) : null}
            {dealStage !== null ? (
              <div className="min-w-0">
                <p className="text-xs text-muted">Owner</p>
                <p className="text-sm text-ink">{dealOwner ?? CONTACT_HEADER_EMPTY.owner}</p>
              </div>
            ) : null}
            <div className="min-w-0">
              <p className="text-xs text-muted">Tags</p>
              {tags.length > 0 ? (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <Badge key={tag} tone="neutral">
                      {tag}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted">{CONTACT_HEADER_EMPTY.tags}</p>
              )}
            </div>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
