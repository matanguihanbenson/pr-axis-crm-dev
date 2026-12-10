import { Avatar } from "@astryxdesign/core/Avatar";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type { Contact } from "@/lib/db/types";
import { sourceLabel } from "@/lib/utils/format";
import { info as coreInfo } from "@/features/core_crm/info";

/**
 * The one identity block for a contact: who this is, how to reach them, and
 * their status. The record page and the edit page both render it, so the two
 * never drift.
 */
export function ContactIdentityCard({
  contact,
  headingLevel = "h1",
  className,
  showName = true,
}: {
  contact: Contact;
  headingLevel?: "h1" | "h2";
  className?: string;
  /** Off where the page bar already carries the name as its title. */
  showName?: boolean;
}) {
  const Heading = headingLevel;

  return (
    <Card className={className}>
      <CardBody className="flex flex-wrap items-start gap-4">
        <Avatar name={contact.name} alt={contact.name} size="lg" tooltip={false} />
        <div className="min-w-0 flex-1">
          {showName ? (
            <div className="flex flex-wrap items-center gap-2">
              <Heading className="min-w-0 break-words text-2xl font-semibold tracking-tight text-ink">
                {contact.name}
              </Heading>
              <InfoPopover title="Contact record" label="Contact record" body={coreInfo.body} />
            </div>
          ) : null}
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            {contact.phone ? (
              <a href={`tel:${contact.phone}`} className="hover:text-ink">
                {contact.phone}
              </a>
            ) : (
              <span>No phone</span>
            )}
            {contact.email ? (
              <a href={`mailto:${contact.email}`} className="break-all hover:text-ink">
                {contact.email}
              </a>
            ) : (
              <span>No email</span>
            )}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">{contact.stage}</Badge>
            <Badge tone="neutral">{sourceLabel(contact.source)}</Badge>
            {contact.replied ? <Badge tone="ok">Replied</Badge> : null}
            {contact.deleted_at ? <Badge tone="warn">Deleted</Badge> : null}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
