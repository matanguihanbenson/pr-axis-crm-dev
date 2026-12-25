import { Users } from "lucide-react";
import { Card, CardBody, CardHeader, Stat } from "@/components/ui/Card";
import { TEAM_SEAT_WORDS, type TeamSeatsModel } from "@/lib/team-seats";

/** The Team screen seat count in the same card style as the plan screens. */
export function TeamSeatsCard({ model }: { model: TeamSeatsModel | null }) {
  if (!model) {
    return (
      <Card>
        <CardHeader
          title="Team seats"
          icon={<Users className="size-4" aria-hidden />}
        />
        <CardBody className="border-t border-hairline pt-4">
          <p role="status" className="text-xs text-muted">
            {TEAM_SEAT_WORDS.unread}
          </p>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Team seats"
        description={`Your ${model.planLabel} plan and how many seats are in use. An open invite uses one seat.`}
        icon={<Users className="size-4" aria-hidden />}
      />
      <CardBody className="space-y-3 border-t border-hairline pt-4">
        <dl className="grid grid-cols-2 gap-4">
          <Stat label={TEAM_SEAT_WORDS.includedLabel} value={model.includedText} />
          <Stat label={TEAM_SEAT_WORDS.inUseLabel} value={model.usedText} />
        </dl>
        {model.extraLine ? <p className="text-xs text-muted">{model.extraLine}</p> : null}
        {model.starterLine ? <p className="text-xs text-muted">{model.starterLine}</p> : null}
        {model.limitLine ? (
          <p role="status" className="text-xs text-danger">
            {model.limitLine}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
