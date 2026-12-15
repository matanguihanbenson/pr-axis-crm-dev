"use client";

import { DropdownMenu, type DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { Check, ChevronDown, CreditCard, Plus, Store } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useToast } from "@/components/shared/useToast";
import { switchTenantAction } from "@/lib/auth/membership-actions";
import { ADD_BUSINESS_COPY } from "@/lib/business-words";
import type { Business } from "@/lib/db/membership";
import { AddBusinessDialog } from "./AddBusinessDialog";

/**
 * One login, several businesses. The list comes from tenant_members, so a
 * business the user is not a member of is never in it, and the action refuses
 * one that is guessed.
 */
export function BusinessSwitcher({
  businesses,
  onSwitched,
  isCollapsed = false,
  canAddBusiness = false,
}: {
  businesses: Business[];
  onSwitched?: () => void;
  /** The sidebar rail is collapsed, so the trigger is the store icon alone. */
  isCollapsed?: boolean;
  /** Only the owner can add a business; staff never see the item. */
  canAddBusiness?: boolean;
}) {
  const toast = useToast();
  const router = useRouter();
  const [isSwitching, startSwitch] = useTransition();
  const [addOpen, setAddOpen] = useState(false);

  if (businesses.length === 0) return null;

  const active = businesses.find((business) => business.isActive) ?? null;

  const switchTo = (business: Business) => {
    startSwitch(async () => {
      const result = await switchTenantAction(business.tenantId);
      if (result.error) {
        toast.error("Could not switch business", result.error);
        return;
      }

      toast.success("Business switched", `You are now working in ${business.businessName}.`);
      onSwitched?.();
    });
  };

  const items: DropdownMenuOption[] = [
    ...businesses.map((business) => ({
      id: business.tenantId,
      label: business.businessName,
      icon: <Icon icon={business.isActive ? Check : Store} size="sm" />,
      isDisabled: isSwitching || business.isActive,
      onClick: () => switchTo(business),
    })),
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
