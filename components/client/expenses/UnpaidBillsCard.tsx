"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { markBillPaidAction } from "@/app/(client)/expenses/actions";
import { formatMoney } from "@/lib/utils/money";
import { paymentDayWords } from "@/lib/contact-money-with";
import { UNPAID_BILL, unpaidBillLateWords } from "@/lib/unpaid-bills";

export type UnpaidBillRow = {
  id: string;
  name: string;
  cents: number;
  currency: string;
  day: string;
};

export function UnpaidBillsCard({
  bills,
  currency,
  canWrite,
  today,
}: {
  bills: readonly UnpaidBillRow[];
  currency: string | null;
  canWrite: boolean;
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);
  const [gone, setGone] = useState<string[]>([]);

  async function markPaid(bill: UnpaidBillRow) {
    setPending(bill.id);
    toast.info(UNPAID_BILL.marking);
    const result = await markBillPaidAction(bill.id);
    setPending(null);
    if ("error" in result) {
      toast.error(UNPAID_BILL.failed, result.error);
      return;
    }
    setGone((current) => [...current, bill.id]);
    toast.success(UNPAID_BILL.marked);
    router.refresh();
  }

  const shown = bills.filter((bill) => !gone.includes(bill.id));
  if (shown.length === 0) return null;

  return (
    <Card>
      <CardHeader
        title={UNPAID_BILL.title}
        icon={<CalendarClock className="size-4" aria-hidden />}
        description={UNPAID_BILL.description}
      />
      <CardBody className="border-t border-hairline">
        <ul className="divide-y divide-hairline">
          {shown.map((bill) => (
            <li
              key={bill.id}
              className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2 py-2 text-sm"
            >
              <span className="min-w-0 flex-1 truncate text-ink">{bill.name}</span>
              <span className="shrink-0 tabular-nums text-muted">
                {formatMoney(bill.cents / 100, bill.currency || currency)} ·{" "}
                {paymentDayWords(bill.day)}
                {unpaidBillLateWords(bill.day, today)
                  ? ` · ${unpaidBillLateWords(bill.day, today)}`
                  : null}
              </span>
              {canWrite ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="touch-target min-h-11"
                  disabled={pending === bill.id}
                  onClick={() => markPaid(bill)}
                >
                  {pending === bill.id ? UNPAID_BILL.marking : UNPAID_BILL.action}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
