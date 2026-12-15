"use client";

import { useState } from "react";
import { DropdownMenu, type DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { Archive, Check, Ellipsis, Eye, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { markLeadContactedAction } from "@/app/(client)/leads/actions";
import {
  bulkConfirmSentence,
  bulkPressLabel,
  type BulkAction,
} from "@/lib/bulk";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { useRouter } from "next/navigation";

export function LeadRowActions({
  lead,
  onArchive,
  onRemove,
}: {
  lead: { id: string; name: string; href: string; waiting: boolean };
  onArchive: () => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState<BulkAction | null>(null);
  const [marking, setMarking] = useState(false);
  const toast = useToast();
  const router = useRouter();

  async function markContacted() {
    setMarking(true);
    try {
      const result = await markLeadContactedAction(lead.id);
      if (result.error) throw new Error(result.error);
      toast.show(TOAST_COPY.contactUpdated(lead.name));
      router.refresh();
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "Nothing changed.";
      toast.show(toastFailed("mark the lead as contacted", detail));
    } finally {
      setMarking(false);
    }
  }

  const items: DropdownMenuOption[] = [
    {
      id: "open",
      label: "Open lead",
      icon: <Eye aria-hidden className="size-4" />,
      href: lead.href,
    },
    ...(lead.waiting
      ? [
          {
            id: "contacted",
            label: "Mark contacted",
            icon: <Check aria-hidden className="size-4" />,
            isDisabled: marking,
            onClick: () => void markContacted(),
          },
        ]
      : []),
    {
      id: "archive",
      label: "Archive",
      icon: <Archive aria-hidden className="size-4" />,
      onClick: () => setConfirming("archive"),
    },
    {
      id: "remove",
      label: "Remove",
      icon: <Trash2 aria-hidden className="size-4" />,
      variant: "destructive",
      onClick: () => setConfirming("remove"),
    },
  ];

  return (
    <>
      <DropdownMenu
        items={items}
        renderTrigger={(trigger) => (
          <button
            {...trigger}
            type="button"
            aria-label={`Actions for ${lead.name}`}
            title="More actions"
            className="touch-target inline-flex shrink-0 items-center justify-center rounded-control text-muted hover:text-ink"
          >
            <Ellipsis aria-hidden className="size-4" />
          </button>
        )}
      />
      {confirming ? (
        <ConfirmDialog
          open
          title={bulkPressLabel(confirming, "lead", 1)}
          description={bulkConfirmSentence(confirming, "lead", 1)}
          confirmLabel={bulkPressLabel(confirming, "lead", 1)}
          destructive={confirming === "remove"}
          onClose={() => setConfirming(null)}
          onConfirm={async () => {
            if (confirming === "archive") await onArchive();
            else await onRemove();
          }}
        />
      ) : null}
    </>
  );
}
