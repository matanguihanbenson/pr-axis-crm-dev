import type { ReactNode } from "react";
import { Zap } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";

/** The short row of presses the dashboard opens with. */
export function DashboardQuickActions({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardHeader
        title="Quick actions"
        description="The presses you make most."
        icon={<Zap className="size-4" aria-hidden />}
      />
      <CardBody className="border-t border-hairline">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-nowrap">{children}</div>
      </CardBody>
    </Card>
  );
}
