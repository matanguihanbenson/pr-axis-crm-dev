"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/shared/Modal";
import { rowActionButtonClass } from "@/components/shared/RowActions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Checkbox, Input, Textarea } from "@/components/ui/Input";
import { createServiceAction, updateServiceAction } from "@/app/(client)/services/actions";
import { toastFailed } from "@/lib/toast";
import { parsePriceToCents, priceWords, type ServiceRow } from "@/lib/services-words";

/**
 * One small dialog for a new service and for a change to an existing one. The
 * price is typed the way a person writes money, so 25.00 is saved as 2500
 * cents and 0 reads "Free".
 */
export function ServiceDialog({
  service,
  currency,
  iconOnly = false,
}: {
  service?: Pick<ServiceRow, "id" | "name" | "priceCents" | "lengthMinutes" | "description" | "active">;
  currency: string | null;
  iconOnly?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const editing = Boolean(service);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState(service?.name ?? "");
  const [price, setPrice] = useState(
    service ? (service.priceCents / 100).toFixed(2).replace(/\.00$/, "") : "",
  );
  const [length, setLength] = useState(String(service?.lengthMinutes ?? 60));
  const [description, setDescription] = useState(service?.description ?? "");
  const [offered, setOffered] = useState(service?.active ?? true);
  const [error, setError] = useState<string | null>(null);

  const cents = parsePriceToCents(price);

  function close() {
    if (pending) return;
    setOpen(false);
    setError(null);
    if (!editing) {
      setName("");
      setPrice("");
      setLength("60");
      setDescription("");
      setOffered(true);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Add a name for this service.");
      return;
    }
    if (cents === null) {
      setError("Type a price like 25.00. Use 0 for a free service.");
      return;
    }
    const minutes = Number(length);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      setError("Type a length in minutes, from 1 to 1440.");
      return;
    }

    setPending(true);
    try {
      const input = {
        name,
        price,
        lengthMinutes: minutes,
        description: description.trim() ? description : null,
        offered,
      };
      const result = editing
        ? await updateServiceAction(service!.id, input)
        : await createServiceAction(input);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed(editing ? "update the service" : "add the service", result.error));
        return;
      }
      toast.success(editing ? "Service changed" : "Service added");
      if (editing) {
        setOpen(false);
      } else {
        setName("");
        setPrice("");
        setLength("60");
        setDescription("");
        setOffered(true);
        setOpen(false);
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        size="sm"
        variant={editing ? "secondary" : "primary"}
        iconOnly={iconOnly}
        icon={editing ? <Pencil aria-hidden /> : <Plus aria-hidden />}
        onClick={() => setOpen(true)}
        aria-label={editing ? `Edit ${service!.name}` : undefined}
        title={iconOnly ? "Edit service" : undefined}
        className={iconOnly ? rowActionButtonClass("accent") : undefined}
      >
        {iconOnly ? undefined : editing ? "Edit" : "Add a service"}
      </Button>

      <Modal
        open={open}
        onClose={close}
        title={editing ? `Edit ${service!.name}` : "Add a service"}
        description="What it is called, what it costs and how long it takes."
        width="31.25rem"
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="service-form" disabled={pending}>
              {pending ? "Saving" : editing ? "Save" : "Add service"}
            </Button>
          </>
        }
      >
        <form id="service-form" onSubmit={submit} className="grid gap-3">
          <Input
            label="Name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Bike tune-up"
            maxLength={120}
            required
          />
          <Input
            label="Price"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            placeholder="25.00"
            inputMode="decimal"
            maxLength={20}
            hint={cents === 0 ? `This service is free: ${priceWords(0, currency)}.` : undefined}
            required
          />
          <Input
            label="Length in minutes"
            value={length}
            onChange={(event) => setLength(event.target.value)}
            inputMode="numeric"
            maxLength={4}
            required
          />
          <Textarea
            label="Description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What the customer gets"
            maxLength={200}
          />
          <Checkbox
            label="Still offered"
            defaultChecked={service?.active ?? true}
            onChange={setOffered}
          />
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </form>
      </Modal>
    </>
  );
}
