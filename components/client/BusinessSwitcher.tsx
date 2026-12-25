"use client";

import { DropdownMenu, type DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { Check, ChevronDown, CreditCard, Plus, Store } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useToast } from "@/components/shared/useToast";
import { switchTenantAction } from "@/lib/auth/membership-actions";
import { ADD_BUSINESS_COPY } from "@/lib/business-words";
import type { Business } from "@/lib/db/membership";
import { SWITCHER_SLOT_COPY, switcherSlotState } from "@/lib/switcher-slots";
import { AddBusinessDialog } from "./AddBusinessDialog";
import {
  SWITCH_OVERLAY_FADE_MS,
  SWITCH_OVERLAY_MIN_MS,
  useSwitchOverlay,
} from "./SwitchOverlay";

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * One login, several businesses. The list comes from tenant_members, so a
 * business the user is not a member of is never in it, and the action refuses
 * one that is guessed.
 */
export function BusinessSwitcher({
  businesses,
  availableSlots = 0,
  slotsUnreadable = false,
  onSwitched,
  isCollapsed = false,
  canAddBusiness = false,
}: {
  businesses: Business[];
  /** Open places the owner can fill: plan allowance plus empty bought slots. */
  availableSlots?: number;
  /** The owner's open-slot count could not be read; show the quiet line instead of rows. */
  slotsUnreadable?: boolean;
  onSwitched?: () => void;
  /** The sidebar rail is collapsed, so the trigger is the store icon alone. */
  isCollapsed?: boolean;
  /** Only the owner can add a business; staff never see the item. */
  canAddBusiness?: boolean;
}) {
  const toast = useToast();
  const router = useRouter();
  const overlay = useSwitchOverlay();
  const [isSwitching, startSwitch] = useTransition();
  const [addOpen, setAddOpen] = useState(false);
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

  if (businesses.length === 0) return null;

  const active = businesses.find((business) => business.isActive) ?? null;

  const switchTo = (business: Business) => {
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

        if (onSwitched) {
          onSwitched();
        } else {
          // Re-fetch the current route so the client router cache drops the old business.
          router.refresh();
        }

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

  const slotState = switcherSlotState({ canAddBusiness, availableSlots, slotsUnreadable });
  const slotItems: DropdownMenuOption[] =
    slotState.kind === "slots"
      ? Array.from({ length: slotState.count }, (_, index) => ({
          id: `available-slot-${index + 1}`,
          label: SWITCHER_SLOT_COPY.label,
          description: SWITCHER_SLOT_COPY.description,
          isDisabled: isSwitching,
          onClick: () => setAddOpen(true),
        }))
      : [];
  const slotNotice: DropdownMenuOption[] =
    slotState.kind === "unreadable"
      ? [
          {
            type: "section" as const,
            id: "slots-unreadable",
            title: SWITCHER_SLOT_COPY.unreadable,
            items: [],
          },
        ]
      : [];

  const items: DropdownMenuOption[] = [
    ...businesses.map((business) => ({
      id: business.tenantId,
      label: business.businessName,
      icon: <Icon icon={business.isActive ? Check : Store} size="sm" />,
      isDisabled: isSwitching || business.isActive,
      onClick: () => switchTo(business),
    })),
    ...slotItems,
    ...slotNotice,
    ...(canAddBusiness
      ? [
          { type: "divider" as const },
          {
            id: "plan-payment",
            label: "Plan and payment",
            icon: <Icon icon={CreditCard} size="sm" />,
            onClick: () => router.push("/settings?tab=money"),
          },
          {
            id: "add-business",
            label: ADD_BUSINESS_COPY.item,
            icon: <Icon icon={Plus} size="sm" />,
            onClick: () => setAddOpen(true),
          },
        ]
      : []),
  ];

  return (
    <>
      <DropdownMenu
        // A collapsed rail has no room under the icon, so the menu opens beside it.
        placement={isCollapsed ? "end" : "below"}
        alignment="start"
        menuWidth={260}
        items={items}
        renderTrigger={(trigger) =>
          isCollapsed ? (
            <button
              {...trigger}
              type="button"
              aria-label={active ? `Business, ${active.businessName}. Switch business` : "Choose a business"}
              className="flex size-8 touch-target items-center justify-center rounded-control border border-hairline hover:bg-surface aria-expanded:bg-surface"
            >
              <Icon icon={Store} size="sm" color="secondary" />
            </button>
          ) : (
            <button
              {...trigger}
              type="button"
              aria-label={active ? `Business, ${active.businessName}. Switch business` : "Choose a business"}
              className="flex w-full touch-target items-center gap-2 rounded-control border border-hairline px-2 py-1.5 text-left hover:bg-surface aria-expanded:bg-surface"
            >
              <Icon icon={Store} size="sm" color="secondary" />
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink">
                {active?.businessName ?? "Choose a business"}
              </span>
              <Icon icon={ChevronDown} size="xsm" color="secondary" />
            </button>
          )
        }
      />
      {canAddBusiness ? (
        <AddBusinessDialog open={addOpen} onClose={() => setAddOpen(false)} />
      ) : null}
    </>
  );
}
