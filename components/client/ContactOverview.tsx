import Link from "next/link";
import { ListChecks, PhoneForwarded } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import type { ContactDeal } from "@/lib/db/contact-page";
import { formatDate } from "@/lib/utils/format";

export function ContactOverview({ deals, hasTasks, contactId }: {
  deals: ContactDeal[];
  hasTasks: boolean;
  contactId: string;
}) {
  const next = deals
    .filter((deal) => deal.nextAction && deal.actionDue)
    .sort((a, b) => a.actionDue!.localeCompare(b.actionDue!) || a.id.localeCompare(b.id))[0];

  return (
    <Card>
      <CardHeader
        title="Next follow-up"
        icon={<PhoneForwarded className="size-4" aria-hidden />}
        action={hasTasks && (
          <Button href={`/tasks?person=${contactId}`} size="sm" icon={<ListChecks aria-hidden />}>Tasks</Button>
        )}
      />
      <CardBody className="border-t border-hairline">
        {next ? (
          <Link href={next.href} className="block text-sm wrap-anywhere hover:underline">
            <p className="font-medium text-ink">{next.nextAction}</p>
            <p className="mt-1 text-xs text-accent">{next.title} · Due {formatDate(next.actionDue, "UTC")}</p>
          </Link>
        ) : <EmptyState compact icon={PhoneForwarded} title="No follow-up scheduled." />}
      </CardBody>
    </Card>
  );
}
