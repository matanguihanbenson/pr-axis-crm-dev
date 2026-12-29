"use client";

import { useState, useTransition } from "react";
import { CalendarDays } from "lucide-react";
import { rotatePhoneCalendarAction } from "@/app/(client)/calendar/actions";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PHONE_CALENDAR, calendarFeedPath } from "@/lib/calendar-feed";

/** The one address Ana gives her phone calendar, with a copy and a replace. */
export function PhoneCalendarCard({ secret, origin }: { secret: string; origin: string }) {
  const toast = useToast();
  const [current, setCurrent] = useState(secret);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  const address = `${origin}${calendarFeedPath(current)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      toast.success(PHONE_CALENDAR.copiedToast);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("The address was not copied.", "Select the address and copy it by hand.");
    }
  };

  const rotate = () => {
    startTransition(async () => {
      const result = await rotatePhoneCalendarAction();
      if (result.error || !result.secret) {
        toast.error("The new address was not made.", result.error ?? undefined);
        return;
      }
      setCurrent(result.secret);
      setCopied(false);
      toast.success(PHONE_CALENDAR.rotatedToast);
    });
  };

  return (
    <Card>
      <CardHeader
        title={PHONE_CALENDAR.title}
        icon={<CalendarDays className="size-4" aria-hidden />}
        info={<InfoPopover title={PHONE_CALENDAR.infoTitle} body={PHONE_CALENDAR.infoBody} />}
      />
      <CardBody className="space-y-3 border-t border-hairline">
        <p className="text-sm text-ink">{PHONE_CALENDAR.line}</p>
        <label className="block space-y-1">
          <span className="text-xs text-muted">{PHONE_CALENDAR.addressLabel}</span>
          <input
            readOnly
            value={address}
            aria-label={PHONE_CALENDAR.addressLabel}
            onFocus={(event) => event.currentTarget.select()}
            className="min-h-11 w-full rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink wrap-anywhere"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={copy} className="min-h-11">
            {copied ? PHONE_CALENDAR.copied : PHONE_CALENDAR.copy}
          </Button>
          <Button size="sm" variant="secondary" onClick={rotate} disabled={pending} className="min-h-11">
            {PHONE_CALENDAR.rotate}
          </Button>
        </div>
        <p className="text-xs text-muted">{PHONE_CALENDAR.warning}</p>
      </CardBody>
    </Card>
  );
}
