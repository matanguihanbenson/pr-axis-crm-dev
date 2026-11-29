"use client";

import Link from "next/link";
import { useState, useTransition, type DragEvent } from "react";
import { moveContactStageAction } from "@/app/(client)/pipeline/actions";
import { useToast } from "@/components/shared/useToast";
import type { Contact, PipelineStage } from "@/lib/db/types";
import { formatRelative } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { toastFailed } from "@/lib/toast";

/**
 * The signature pipeline board. Dragging a card to another column changes the
 * contact's stage, which is the same row the Contacts list shows. On a phone it
 * becomes a list grouped by stage.
 */
export function PipelineBoard({
  stages,
  contacts,
  readOnly = false,
}: {
  stages: PipelineStage[];
  contacts: Contact[];
  /** Preview mode: no drag, no stage writes, and the cards do not link away. */
  readOnly?: boolean;
}) {
  const interactive = !readOnly;
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function move(contactId: string, stage: string) {
    const name = contacts.find((contact) => contact.id === contactId)?.name ?? "The contact";
    setDragging(null);
    setTarget(null);
    startTransition(async () => {
      let error: string | null = null;
      try {
        ({ error } = await moveContactStageAction(contactId, stage));
      } catch {
        // The action returns its own copy; a transport failure still must not
        // surface a raw message here.
        error = "The stage was not changed. Check your connection and try again.";
      }
      if (error) {
        toast.show(toastFailed("change the stage", error));
        return;
      }
      toast.success("Stage changed", `${name} moved to ${stage}.`);
    });
  }

  const byStage = new Map<string, Contact[]>();
  for (const stage of stages) byStage.set(stage.name, []);
  for (const contact of contacts) {
    const list = byStage.get(contact.stage);
    if (list) list.push(contact);
  }

  return (
    <div className={cn(pending && "opacity-70")}>
      <div className="hidden gap-3 md:flex">
        {stages.map((stage) => {
          const cards = byStage.get(stage.name) ?? [];
          return (
            <div
              key={stage.id}
              {...(interactive
                ? {
                    onDragOver: (event: DragEvent<HTMLDivElement>) => {
                      event.preventDefault();
                      setTarget(stage.name);
                    },
                    onDragLeave: () =>
                      setTarget((current) => (current === stage.name ? null : current)),
                    onDrop: (event: DragEvent<HTMLDivElement>) => {
                      event.preventDefault();
                      if (dragging) move(dragging, stage.name);
                    },
                  }
                : {})}
              className={cn(
                "flex min-h-96 w-0 flex-1 flex-col rounded-card border bg-surface",
                target === stage.name ? "border-accent/40" : "border-hairline",
              )}
            >
              <div className="flex items-center justify-between border-b border-hairline px-3 py-2">
                <p className="text-xs font-medium text-ink">{stage.name}</p>
                <span className="text-[11px] tabular-nums text-muted">{cards.length}</span>
              </div>
              <div className="flex flex-1 flex-col gap-2 p-2">
                {cards.length === 0 ? (
                  <p className="px-1 py-4 text-xs text-muted">No one in this stage.</p>
                ) : (
                  cards.map((contact) => (
                    <article
                      key={contact.id}
                      {...(interactive
                        ? {
                            draggable: true,
                            onDragStart: () => setDragging(contact.id),
                            onDragEnd: () => setDragging(null),
                          }
                        : {})}
                      className={cn(
                        "rounded-control border border-hairline bg-raised p-2.5",
                        interactive && "cursor-grab active:cursor-grabbing",
                      )}
                    >
                      {interactive ? (
                        <Link
                          href={`/contacts/${contact.id}`}
                          className="block text-sm font-medium text-ink hover:underline"
                        >
                          {contact.name}
                        </Link>
                      ) : (
                        <span className="block text-sm font-medium text-ink">{contact.name}</span>
                      )}
                      <p className="mt-0.5 truncate text-[11px] text-muted">{contact.phone}</p>
                      <p className="mt-1 text-[11px] text-muted">
                        {formatRelative(contact.last_activity_at)}
                      </p>
                    </article>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-5 md:hidden">
        {stages.map((stage) => {
          const cards = byStage.get(stage.name) ?? [];
          return (
            <section key={stage.id}>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-medium text-ink">{stage.name}</h2>
                <span className="text-xs tabular-nums text-muted">{cards.length}</span>
              </div>
              {cards.length === 0 ? (
                <p className="rounded-control border border-dashed border-hairline px-3 py-3 text-xs text-muted">
                  No one in this stage.
                </p>
              ) : (
                <ul className="divide-y divide-hairline rounded-card border border-hairline">
                  {cards.map((contact) => {
                    const row = (
                      <>
                        <span className="min-w-0">
                          <span className="block truncate text-sm text-ink">{contact.name}</span>
                          <span className="block text-[11px] text-muted">{contact.phone}</span>
                        </span>
                        <span className="shrink-0 text-[11px] text-muted">
                          {formatRelative(contact.last_activity_at)}
                        </span>
                      </>
                    );
                    const className = "flex items-center justify-between gap-3 px-3 py-2.5";
                    return (
                      <li key={contact.id}>
                        {interactive ? (
                          <Link href={`/contacts/${contact.id}`} className={className}>
                            {row}
                          </Link>
                        ) : (
                          <div className={className}>{row}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
