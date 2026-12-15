"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Building2, CreditCard } from "lucide-react";
import { addBusinessAction, addBusinessSlotAction } from "@/lib/auth/business-actions";
import { ADD_BUSINESS_COPY, BUSINESS_ADDRESS_MAX, BUSINESS_NAME_MAX } from "@/lib/business-words";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

type SlotInfo = { priceCents: number; monthlyCents: number };
type FieldErrors = { businessName?: string; addressName?: string; slot?: string };

export function AddBusinessDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [businessName, setBusinessName] = useState("");
  const [addressName, setAddressName] = useState("");
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [needsSlot, setNeedsSlot] = useState(false);
  const [slotInfo, setSlotInfo] = useState<SlotInfo | null>(null);
  const [slotAdded, setSlotAdded] = useState(false);
  const [pending, setPending] = useState(false);
  const [slotPending, setSlotPending] = useState(false);

  function reset() {
    setBusinessName("");
    setAddressName("");
    setFields({});
    setError(null);
    setNeedsSlot(false);
    setSlotInfo(null);
    setSlotAdded(false);
    setPending(false);
    setSlotPending(false);
  }

  function close() {
    if (pending || slotPending) return;
    reset();
    onClose();
  }

  async function submit() {
    setError(null);
    setPending(true);
    try {
      const result = await addBusinessAction({ businessName, addressName });
      if (result.business) {
        const addedName = result.business.businessName;
        reset();
        onClose();
        toast.success(ADD_BUSINESS_COPY.businessAddedTitle, ADD_BUSINESS_COPY.businessAddedMessage(addedName), {
          icon: Building2,
        });
        router.push("/dashboard");
        router.refresh();
        return;
      }

      if (result.fields && Object.keys(result.fields).length > 0) {
        setFields(result.fields);
        if (result.needsSlot) {
          setNeedsSlot(true);
          setSlotAdded(false);
          if (result.slotPriceCents !== undefined && result.slotMonthlyCents !== undefined) {
            setSlotInfo({ priceCents: result.slotPriceCents, monthlyCents: result.slotMonthlyCents });
          }
        }
        return;
      }

      const message = result.error ?? "The business was not added. Try again.";
      setError(message);
      toast.error("Could not add a business", message);
    } finally {
      setPending(false);
    }
  }

  async function addSlot() {
    setError(null);
    setSlotPending(true);
    try {
      const result = await addBusinessSlotAction(crypto.randomUUID());
      if (result.error || !result.slot) {
        const message = result.error ?? "The slot was not added. Try again.";
        setError(message);
        toast.error("Could not add a slot", message);
        return;
      }
      setSlotInfo({ priceCents: result.slot.priceCents, monthlyCents: result.slot.monthlyCents });
      setNeedsSlot(false);
      setSlotAdded(true);
      setFields((current) => ({ ...current, slot: undefined }));
      toast.success(ADD_BUSINESS_COPY.slotAddedTitle, ADD_BUSINESS_COPY.slotAddedMessage, {
        icon: CreditCard,
      });
    } finally {
      setSlotPending(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={ADD_BUSINESS_COPY.title}
      width="25rem"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={pending || slotPending}>
            {ADD_BUSINESS_COPY.cancel}
          </Button>
          {needsSlot ? (
            <Button variant="primary" onClick={addSlot} disabled={slotPending || pending}>
              {slotPending ? "Adding slot" : ADD_BUSINESS_COPY.addSlot}
            </Button>
          ) : (
            <Button variant="primary" onClick={submit} disabled={pending || slotPending}>
              {pending ? "Creating" : ADD_BUSINESS_COPY.create}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <Input
          label={ADD_BUSINESS_COPY.businessName}
          value={businessName}
          onChange={(event) => {
            setBusinessName(event.target.value);
            if (fields.businessName) setFields((current) => ({ ...current, businessName: undefined }));
          }}
          error={fields.businessName}
          maxLength={BUSINESS_NAME_MAX}
          required
        />
        <div className="space-y-1.5">
          <Input
            label={ADD_BUSINESS_COPY.addressName}
            hint={ADD_BUSINESS_COPY.addressHint}
            value={addressName}
            onChange={(event) => {
              setAddressName(event.target.value);
              if (fields.addressName) setFields((current) => ({ ...current, addressName: undefined }));
            }}
            error={fields.addressName}
            maxLength={BUSINESS_ADDRESS_MAX}
            required
          />
          {fields.slot ? (
            <p role="alert" className="text-xs text-danger">
              {fields.slot}
            </p>
          ) : null}
        </div>
        {slotAdded && slotInfo ? (
          <div role="status" className="space-y-1 rounded-control bg-raised p-3 text-xs text-ink">
            <p className="font-medium">
              {ADD_BUSINESS_COPY.slotAddedTitle}. {ADD_BUSINESS_COPY.slotAddedMessage}
            </p>
            <p>{ADD_BUSINESS_COPY.slotKept(slotInfo.priceCents)}</p>
            <p>{ADD_BUSINESS_COPY.slotMonthly(slotInfo.monthlyCents)}</p>
          </div>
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
