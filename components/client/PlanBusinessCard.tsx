"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { useToast } from "@/components/shared/useToast";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { switchTenantAction } from "@/lib/auth/membership-actions";
import {
  PLAN_BUSINESS_COPY,
  type PlanBusinessContext,
  type PlanBusinessRow,
} from "@/lib/plan-businesses";
import {
  SWITCH_OVERLAY_FADE_MS,
  SWITCH_OVERLAY_MIN_MS,
  useSwitchOverlay,
} from "./SwitchOverlay";

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * The owner's businesses under the plan heading. Each other business switches
 * through the same server action and overlay as the sidebar business switcher.
 */
export function PlanBusinessCard({ context }: { context: PlanBusinessContext }) {
  const router = useRouter();
  const toast = useToast();
  const overlay = useSwitchOverlay();
  const [isSwitching, startSwitch] = useTransition();
  const busyRef = useRef(false);
  const releaseTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (releaseTimer.current !== null) {
        window.clearTimeout(releaseTimer.current);
        releaseTimer.current = null;
      }
    };
  }, []);

  const switchTo = (business: PlanBusinessRow) => {
    if (business.isActive || busyRef.current || isSwitching) return;
    busyRef.current = true;
    overlay.show({ businessName: business.businessName, logoUrl: business.logoUrl ?? null });
    const startedAt = Date.now();

    startSwitch(async () => {
      let failed = false;
      try {
        const result = await switchTenantAction(business.tenantId);
        if (result.error) {
          failed = true;
          toast.error("Could not switch business", result.error);
          return;
        }
        router.refresh();
        const remaining = Math.max(0, SWITCH_OVERLAY_MIN_MS - (Date.now() - startedAt));
        if (remaining > 0) await wait(remaining);
        toast.success("Business switched", `You are now working in ${business.businessName}.`);
        overlay.finish();
        releaseTimer.current = window.setTimeout(() => {
          releaseTimer.current = null;
          busyRef.current = false;
        }, SWITCH_OVERLAY_FADE_MS);
      } catch (cause) {
        failed = true;
        const message =
          cause instanceof Error && cause.message
            ? cause.message
            : "The switch did not work. Try again.";
        toast.error("Could not switch business", message);
      } finally {
        if (failed) {
          overlay.hide();
          busyRef.current = false;
        }
      }
    });
  };

  return (
    <section aria-label={PLAN_BUSINESS_COPY.sectionLabel}>
      <Card>
        <CardHeader title={context.heading} />
        <CardBody className="border-t border-hairline p-0">
          <ul className="divide-y divide-hairline">
            {context.rows.map((row) => (
              <li key={row.tenantId}>
                {row.isActive ? (
                  <p
                    aria-current="true"
                    className="touch-target flex min-h-11 items-center px-4 py-2.5 text-sm font-medium text-ink"
                  >
                    {`${row.businessName}, ${row.planLabel}, ${PLAN_BUSINESS_COPY.current}`}
                  </p>
                ) : (
                  <Link
                    href="/choose-business"
                    aria-disabled={isSwitching ? true : undefined}
                    className="touch-target flex min-h-11 w-full items-center px-4 py-2.5 text-sm text-ink underline-offset-2 hover:bg-surface hover:underline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                    onClick={(event) => {
                      event.preventDefault();
                      switchTo(row);
                    }}
                  >
                    {`${row.businessName}, ${row.planLabel}, ${PLAN_BUSINESS_COPY.switchTo}`}
                  </Link>
                )}
              </li>
            ))}
          </ul>
          <p className="border-t border-hairline px-4 py-3 text-xs leading-4 text-muted">
            {context.rule}
          </p>
        </CardBody>
      </Card>
    </section>
  );
}
