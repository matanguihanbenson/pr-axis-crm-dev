import { Avatar } from "@astryxdesign/core/Avatar";
import { ContactMethods } from "@/components/shared/ContactMethods";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type { Contact } from "@/lib/db/types";
import { sourceLabel, formatRelative } from "@/lib/utils/format";
import { info as coreInfo } from "@/features/core_crm/info";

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
      <CardBody className="flex flex-wrap items-center justify-between gap-3">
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
              {contact.deleted_at && <Badge tone="warn">Deleted</Badge>}
            </p>
          </header>
        </section>
        <ContactMethods phone={contact.phone} email={contact.email} />
      </CardBody>
    </Card>
  );
}
