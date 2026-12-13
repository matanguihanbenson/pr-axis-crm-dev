import Link from "next/link";
import { ContactCompanyCard } from "./ContactCompanyCard";
import { FollowUpEditor } from "./FollowUpEditor";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { FactList } from "@/components/shared/FactList";
import { TagList } from "@/components/shared/TagList";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { Contact, Company, Opportunity } from "@/lib/db/types";
import type { followUpAssignees } from "@/lib/db/follow-up";
import {
  formatDate,
  formatDateTime,
  formatRelative,
  sourceLabel,
} from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

export function ContactOverview({
  record,
  companies,
  opportunities,
  members,
  userId,
  pipelineEnabled,
}: {
  record: Contact;
  companies: Company[];
  opportunities: (Opportunity & {
    pipeline_name: string;
    stage_name: string;
  })[];
  members: Awaited<ReturnType<typeof followUpAssignees>> | null;
  userId: string;
  pipelineEnabled: boolean;
}) {
  const next = opportunities
    .filter((row) => !row.closed_at && row.next_action && row.action_due)
    .sort(
      (a, b) =>
        a.action_due!.localeCompare(b.action_due!) || a.id.localeCompare(b.id),
    )[0];
  const owner =
    members?.ok &&
    members.data.find((member) => member.id === next?.action_owner);
  const details: Array<[string, string]> = [
    ["Last activity", formatRelative(record.last_activity_at)],
    ["Added", formatDateTime(record.created_at)],
  ];
  const wonOn = record.won_at ? formatDate(record.won_at) : "No date";

  return (
    <>
      {pipelineEnabled && (
        <Card className="mb-4">
          <CardHeader title="Next follow-up" />
          <CardBody className="border-t border-hairline">
            {next ? (
              <>
                <p className="font-medium text-ink">{next.next_action}</p>
                <p className="mt-1 text-sm text-muted">
                  <Link href={`#follow-up-${next.id}`} className="text-accent">
                    {next.title}
                  </Link>
                  {" · Due "}
                  {formatDate(next.action_due, "UTC")}
                  {owner && ` · ${owner.label}`}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted">No follow-up scheduled.</p>
            )}
          </CardBody>
        </Card>
      )}
      <ContactCompanyCard
        contactId={record.id}
        company={
          companies.find((company) => company.id === record.company_id) ?? null
        }
        companies={companies.filter((company) => !company.archived_at)}
      />

      {opportunities.length > 0 ? (
        <Card className="mt-4">
          <CardHeader
            title="Opportunities"
            description="Every deal this person is on."
          />
          <CardBody className="border-t border-hairline">
            <ul className="divide-y divide-hairline">
              {opportunities.map((opportunity) => (
                <li
                  key={opportunity.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/pipeline?pipeline=${opportunity.pipeline_id}&q=${encodeURIComponent(opportunity.title)}`}
                      className="text-sm text-ink hover:underline"
                    >
                      {opportunity.title}
                    </Link>
                    <p className="text-[0.6875rem] text-muted">
                      {opportunity.pipeline_name} · {opportunity.stage_name}
                    </p>
                    {members &&
                      (members.ok ? (
                        <FollowUpEditor
                          key={opportunity.updated_at}
                          opportunity={opportunity}
                          members={members.data}
                          userId={userId}
                        />
                      ) : (
                        <ErrorBox error={members.error} />
                      ))}
                  </div>
                  <span className="text-xs tabular-nums text-muted">
                    {opportunity.value_amount != null
                      ? formatMoney(
                          opportunity.value_amount,
                          opportunity.value_currency_code,
                        )
                      : "No value"}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      <section className="mt-4">
        <Card>
          <CardHeader title="Details" />
          <CardBody className="border-t border-hairline">
            <p className="text-sm text-muted">
              Came in from {sourceLabel(record.source)} on {formatDate(record.created_at)}. Won on{" "}
              {wonOn}.{" "}
              <Link href={`/leads/${record.id}`} className="text-accent hover:underline">
                See the lead history
              </Link>
            </p>
            <div className="mt-3">
              <FactList rows={details} />
            </div>
            <TagList tags={record.tags} />

            {record.notes ? (
              <div className="mt-3 border-t border-hairline pt-3">
                <p className="text-xs text-muted">Notes</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-ink">
                  {record.notes}
                </p>
              </div>
            ) : null}
          </CardBody>
        </Card>
      </section>
    </>
  );
}
