"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { changeTenantStatus } from "@/app/(admin)/admin/clients/actions";
import { OpenTenantAccountButton } from "@/components/admin/clients/OpenTenantAccountButton";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/components/shared/useToast";
import type { TenantStatus } from "@/lib/db/types";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

type Pending = { label: string; title: string; description: string; status: TenantStatus };

export function ClientRowActions({
  tenantId,
  name,
  status,
  tab,
}: {
  tenantId: string;
  name: string;
  status: TenantStatus;
  tab: "clients" | "offboarded";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  function runStatus(next: TenantStatus, label: string) {
    setPending({
      label,
      title: `${label} ${name}?`,
      description:
        next === "offboarded"
          ? "This sets the client's status to Offboarded and moves them to the Offboarded tab. Their data is kept."
          : next === "paused"
            ? "This pauses the client's automations. Their data is kept and you can resume them at any time."
            : "This sets the client's status to Active and moves them back to the Clients tab.",
      status: next,
    });
  }

  return (
    <div ref={rootRef} className="relative inline-flex flex-col items-end" data-no-row-nav>
      <button
        type="button"
        aria-label={`Actions for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        className="flex h-8 w-8 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-ink"
      >
        <span aria-hidden="true" className="text-base leading-none">
          ⋮
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={`Actions for ${name}`}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
          className="absolute right-0 top-9 z-40 w-48 rounded-card border border-hairline bg-raised p-1 text-left"
        >
          <Link
            role="menuitem"
            href={`/admin/clients/${tenantId}`}
            className="block rounded-control px-2.5 py-1.5 text-xs text-ink hover:bg-surface"
          >
            View details
          </Link>
          {tab === "offboarded" ? (
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false);
                runStatus("active", "Restore");
              }}
              className="block w-full rounded-control px-2.5 py-1.5 text-left text-xs text-ink hover:bg-surface"
            >
              Restore
            </button>
          ) : (
            <>
              <OpenTenantAccountButton
                tenantId={tenantId}
                trigger={({ onClick, disabled }) => (
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onClick();
                    }}
                    disabled={disabled}
                    className="block w-full rounded-control px-2.5 py-1.5 text-left text-xs text-ink hover:bg-surface disabled:opacity-50"
                  >
                    Open tenant account
                  </button>
                )}
              />
              {status === "paused" ? (
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    runStatus("active", "Resume");
                  }}
                  className="block w-full rounded-control px-2.5 py-1.5 text-left text-xs text-ink hover:bg-surface"
                >
                  Resume
                </button>
              ) : (
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    runStatus("paused", "Pause");
                  }}
                  className="block w-full rounded-control px-2.5 py-1.5 text-left text-xs text-ink hover:bg-surface"
                >
                  Pause
                </button>
              )}
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setOpen(false);
                  runStatus("offboarded", "Offboard");
                }}
                className="block w-full rounded-control px-2.5 py-1.5 text-left text-xs text-danger hover:bg-surface"
              >
                Offboard
              </button>
            </>
          )}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-1 max-w-56 text-right text-[0.6875rem] text-danger">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={pending !== null}
        title={pending?.title ?? ""}
        description={pending?.description ?? ""}
        confirmLabel={pending?.label ?? "Confirm"}
        destructive={pending?.status === "offboarded"}
        onClose={() => setPending(null)}
        onConfirm={async () => {
          if (!pending) return;
          const result = await changeTenantStatus(tenantId, pending.status);
          if (result.error) {
            setError(result.error);
            toast.show(toastFailed(`${pending.label.toLowerCase()} the client`, result.error));
            return;
          }
          toast.show(
            pending.status === "offboarded"
              ? TOAST_COPY.clientOffboarded(name)
              : status === "offboarded"
                ? TOAST_COPY.clientRestored(name)
                : pending.status === "paused"
                  ? TOAST_COPY.clientPaused(name)
                  : TOAST_COPY.clientResumed(name),
          );
          router.refresh();
        }}
      />
    </div>
  );
}
