"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  findContactByIdentityForAdmin,
  getMergeInfoForAdmin,
  mergeContacts,
} from "@/app/(admin)/admin/clients/actions";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { ContactMergeInfo } from "@/lib/contact-import";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

type Side = "primary" | "duplicate";

/**
 * D-312 amendment (15 Dec 2026). The staff face may not list a client's
 * customers, even masked. Each side is named by the full email address or
 * phone number the staff member types, and the screen shows only the record's
 * message and appointment counts.
 */
export function MergeContactsDialog({
  tenantId,
  open,
  onClose,
}: {
  tenantId: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [identity, setIdentity] = useState<Record<Side, string>>({
    primary: "",
    duplicate: "",
  });
  const [ids, setIds] = useState<Record<Side, string | null>>({
    primary: null,
    duplicate: null,
  });
  const [info, setInfo] = useState<Record<string, ContactMergeInfo>>({});
  const [miss, setMiss] = useState<Record<Side, boolean>>({
    primary: false,
    duplicate: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setIdentity({ primary: "", duplicate: "" });
    setIds({ primary: null, duplicate: null });
    setInfo({});
    setMiss({ primary: false, duplicate: false });
    setError(null);
    onClose();
  }

  function change(side: Side, value: string) {
    setIdentity((current) => ({ ...current, [side]: value }));
    setIds((current) => ({ ...current, [side]: null }));
    setMiss((current) => ({ ...current, [side]: false }));
  }

  function find(side: Side) {
    const value = identity[side].trim();
    if (value.length < 3) return;
    startTransition(async () => {
      setError(null);
      const found = await findContactByIdentityForAdmin(tenantId, value);
      if (found.error) {
        setError(found.error);
        toast.show(toastFailed("find the contact", found.error));
        return;
      }
      if (!found.id) {
        setIds((current) => ({ ...current, [side]: null }));
        setMiss((current) => ({ ...current, [side]: true }));
        return;
      }
      setMiss((current) => ({ ...current, [side]: false }));
      setIds((current) => ({ ...current, [side]: found.id }));

      const loaded = await getMergeInfoForAdmin(tenantId, found.id);
      if (loaded.error) {
        setError(loaded.error);
        toast.show(toastFailed("read the contact counts", loaded.error));
        return;
      }
      if (loaded.info) {
        setInfo((current) => ({ ...current, [found.id as string]: loaded.info as ContactMergeInfo }));
      }
    });
  }

  function merge() {
    if (!ids.primary || !ids.duplicate) return;
    startTransition(async () => {
      setError(null);
      const result = await mergeContacts(tenantId, ids.primary as string, ids.duplicate as string);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("merge the contacts", result.error));
        return;
      }
      toast.show(TOAST_COPY.contactsMerged());
      router.refresh();
      close();
    });
  }

  const sameContact = ids.primary && ids.duplicate && ids.primary === ids.duplicate;

  return (
    <Modal
      open={open}
      onClose={close}
      title="Merge duplicate contacts"
      description="The record you keep takes the other's messages and appointments. The other is deleted and can be restored from the deleted records."
      width="38.75rem"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={pending || !ids.primary || !ids.duplicate || Boolean(sameContact)}
            onClick={merge}
          >
            {pending ? "Merging" : "Merge contacts"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {(["primary", "duplicate"] as const).map((side) => {
          const id = ids[side];
          const detail = id ? info[id] : undefined;
          return (
            <div key={side} className="space-y-2">
              <p className="text-sm font-semibold text-ink">
                {side === "primary" ? "Keep this record" : "Merge this record in"}
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <Input
                  label={
                    side === "primary"
                      ? "Email address or phone number of the record to keep"
                      : "Email address or phone number of the record to merge in"
                  }
                  className="min-w-48 flex-1"
                  value={identity[side]}
                  onChange={(event) => change(side, event.target.value)}
                />
                <Button
                  variant="secondary"
                  disabled={pending || identity[side].trim().length < 3}
                  onClick={() => find(side)}
                >
                  Find
                </Button>
              </div>
              {miss[side] ? (
                <p role="alert" className="text-xs text-danger">
                  No customer matches that email address or phone number.
                </p>
              ) : null}
              {detail ? (
                <p className="rounded-control border border-hairline px-3 py-2 text-xs text-muted">
                  {detail.messages} messages · {detail.appointments} appointments
                </p>
              ) : null}
            </div>
          );
        })}

        {sameContact ? (
          <p role="alert" className="text-xs text-danger">
            Pick two different contacts.
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

      </div>
    </Modal>
  );
}
