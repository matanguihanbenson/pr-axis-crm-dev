"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { DropdownMenu, type DropdownMenuOption } from "@astryxdesign/core/DropdownMenu";
import { Stack } from "@astryxdesign/core/Stack";
import {
  Archive,
  Building2,
  CalendarDays,
  Check,
  Clock,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileClock,
  Mail,
  MoreHorizontal,
  MoveRight,
  Pencil,
  Phone,
  PauseCircle,
  RotateCcw,
  Settings2,
  Trash2,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { toastFailed } from "@/lib/toast";

export type RowActionIcon =
  | "archive"
  | "calendar"
  | "clock"
  | "company"
  | "complete"
  | "copy"
  | "delete"
  | "edit"
  | "external"
  | "history"
  | "mail"
  | "move"
  | "open"
  | "pause"
  | "phone"
  | "restore"
  | "view"
  | "user";

export type RowActionItem = {
  label: string;
  icon: RowActionIcon;
  href?: string;
  control?: ReactNode;
  target?: "_blank" | "_self";
  rel?: string;
  onSelect?: () => void | Promise<void>;
  copyText?: string;
  disabled?: boolean;
  destructive?: boolean;
  confirm?: {
    title: string;
    description: string;
    confirmLabel: string;
  };
};

export type RowActionTone = "neutral" | "accent" | "success" | "warning" | "destructive";

const ROW_ACTION_BUTTON_BASE =
  "touch-target size-8 shrink-0 rounded-control border p-0 transition-colors disabled:cursor-not-allowed disabled:opacity-60";

const ROW_ACTION_TONE_CLASSES: Record<RowActionTone, string> = {
  neutral: "border-hairline bg-raised text-ink hover:border-accent/40 hover:bg-accent/10 hover:text-accent active:bg-accent/15 aria-expanded:border-accent/40 aria-expanded:bg-accent/10 aria-expanded:text-accent",
  accent: "border-accent/35 bg-accent/10 text-accent hover:bg-accent/15 active:bg-accent/20",
  success: "border-ok/30 bg-ok/10 text-ok hover:bg-ok/15 active:bg-ok/20",
  warning: "border-warn/30 bg-warn/10 text-warn hover:bg-warn/15 active:bg-warn/20",
  destructive: "border-danger/30 bg-danger/10 text-danger hover:bg-danger/15 active:bg-danger/20",
};

export function rowActionButtonClass(tone: RowActionTone = "neutral") {
  return `${ROW_ACTION_BUTTON_BASE} ${ROW_ACTION_TONE_CLASSES[tone]}`;
}

function rowActionTone(item: Pick<RowActionItem, "icon" | "destructive">): RowActionTone {
  if (item.destructive || item.icon === "delete") return "destructive";
  if (item.icon === "complete") return "success";
  if (item.icon === "pause") return "warning";
  if (item.icon === "restore") return "accent";
  return "neutral";
}

export function splitRowActions(items: Array<RowActionItem | null | false>) {
  const available = items.filter((item): item is RowActionItem => Boolean(item));
  return { primary: available.slice(0, 3), secondary: available.slice(3) };
}

const ICONS: Record<RowActionIcon, LucideIcon> = {
  archive: Archive,
  calendar: CalendarDays,
  clock: Clock,
  company: Building2,
  complete: CheckCircle2,
  copy: Copy,
  delete: Trash2,
  edit: Pencil,
  external: ExternalLink,
  history: FileClock,
  mail: Mail,
  move: MoveRight,
  open: Eye,
  pause: PauseCircle,
  phone: Phone,
  restore: RotateCcw,
  view: Eye,
  user: UserRound,
};

function ActionGlyph({ name, className = "size-4" }: { name: RowActionIcon; className?: string }) {
  const Icon = ICONS[name];
  return <Icon aria-hidden className={className} />;
}

export function RowActions({ name, items }: { name: string; items: Array<RowActionItem | null | false> }) {
  const { primary, secondary } = splitRowActions(items);
  const [confirmation, setConfirmation] = useState<RowActionItem | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const toast = useToast();

  if (!primary.length) return null;

  async function run(item: RowActionItem) {
    if (item.confirm) {
      setConfirmation(item);
      return;
    }
    if (item.copyText !== undefined) {
      try {
        await navigator.clipboard.writeText(item.copyText);
        setCopiedLabel(item.label);
      } catch {
        toast.show(toastFailed("copy the value", "Allow clipboard access and try again."));
      }
      return;
    }
    await item.onSelect?.();
  }

  const menuItems: DropdownMenuOption[] = secondary.flatMap((item, index) => [
    ...(index > 0 ? [{ type: "divider" as const }] : []),
    {
      id: `${item.label}-${index}`,
      label: item.label,
      icon: <ActionGlyph name={item.icon} />,
      href: item.confirm || item.copyText !== undefined ? undefined : item.href,
      target: item.target,
      rel: item.rel,
      isDisabled: item.disabled,
      variant: item.destructive || item.icon === "delete" ? "destructive" : "default",
      ...(item.href && !item.confirm && item.copyText === undefined
        ? {}
        : { onClick: () => void run(item) }),
    },
  ]);

  return (
    <>
      <span
        className="flex items-center justify-end gap-1.5 max-xl:min-w-0 max-xl:max-w-full max-xl:flex-wrap"
        data-no-row-nav
      >
        {primary.map((item, index) => (
          item.control ? (
            <Stack key={`${item.label}-${index}`} as="span" direction="horizontal" align="center" data-no-row-nav>
              {item.control}
            </Stack>
          ) : (
            <Button
              key={`${item.label}-${index}`}
              type="button"
              size="sm"
              variant={item.destructive ? "danger" : "secondary"}
              iconOnly
              icon={item.copyText !== undefined && copiedLabel === item.label
                ? <Check aria-hidden className="size-4" />
                : <ActionGlyph name={item.icon} />}
              aria-label={item.copyText !== undefined && copiedLabel === item.label
                ? `${item.label} copied`
                : `${item.label} ${name}`}
              title={item.copyText !== undefined && copiedLabel === item.label ? "Copied" : item.label}
              disabled={item.disabled}
              href={item.href && !item.confirm && item.copyText === undefined ? item.href : undefined}
              target={item.target}
              rel={item.rel}
              className={rowActionButtonClass(rowActionTone(item))}
              onClick={item.href && !item.confirm && item.copyText === undefined ? undefined : () => void run(item)}
            />
          )
        ))}
        {secondary.length > 0 ? (
          <DropdownMenu
            items={menuItems}
            placement="below"
            alignment="end"
            menuWidth={192}
            menuMaxHeight={384}
            renderTrigger={(trigger) => (
              <Button
                {...trigger}
                ref={trigger.ref}
                type="button"
                size="sm"
                variant="secondary"
                iconOnly
                icon={<MoreHorizontal aria-hidden className="size-4" />}
                aria-label={`More actions for ${name}`}
                title="More actions"
                className={rowActionButtonClass()}
              />
            )}
          />
        ) : null}
      </span>
      {confirmation ? (
        <ConfirmDialog
          open
          title={confirmation.confirm?.title ?? confirmation.label}
          description={confirmation.confirm?.description ?? "Confirm this change."}
          confirmLabel={confirmation.confirm?.confirmLabel ?? confirmation.label}
          destructive={confirmation.destructive ?? false}
          onClose={() => setConfirmation(null)}
          onConfirm={async () => {
            await confirmation.onSelect?.();
            if (confirmation.copyText !== undefined) {
              await navigator.clipboard.writeText(confirmation.copyText);
            }
          }}
        />
      ) : null}
    </>
  );
}
