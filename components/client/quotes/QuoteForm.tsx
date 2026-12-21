"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { SearchablePicker } from "@/components/shared/SearchablePicker";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { createQuoteAction, searchQuotePeople, updateQuoteAction } from "@/app/(client)/quotes/actions";
import { parsePriceToCents } from "@/lib/services-words";
import {
  QUOTE_REFUSED,
  lineTotalCents,
  quoteTotalWords,
  quotePriceWords,
  type QuoteFormInitial,
  type QuoteLineInput,
} from "@/lib/quotes-words";

type Person = { id: string; label: string; description?: string };
type DraftLine = { key: number; description: string; quantity: string; price: string };

const NO_SERVICE = { value: "", label: "No service" };
const NEW_LINE = (key: number): DraftLine => ({ key, description: "", quantity: "1", price: "" });

/**
 * One form: who it is for, what the job is, the lines, and a total that follows
 * the lines as they are typed. The total is never typed by hand.
 */
export function QuoteForm({
  services,
  currency,
  initial,
}: {
  services: Array<{ id: string; name: string; priceCents: number }>;
  currency: string | null;
  initial?: QuoteFormInitial;
}) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [person, setPerson] = useState<Person | null>(initial?.person ?? null);
  const [serviceId, setServiceId] = useState(initial?.serviceId ?? "");
  const [validUntil, setValidUntil] = useState<string | null>(initial?.validUntil ?? null);
  const [note, setNote] = useState(initial?.note ?? "");
  const [lines, setLines] = useState<DraftLine[]>(() =>
    initial && initial.lines.length > 0
      ? initial.lines.map((line, index) => ({
          key: index + 1,
          description: line.description,
          quantity: line.quantity,
          price: line.price,
        }))
      : [NEW_LINE(1)],
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function patchLine(key: number, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function chooseService(value: string) {
    setServiceId(value);
    const service = services.find((row) => row.id === value);
    if (!service) return;
    const price = (service.priceCents / 100).toFixed(2);
    setLines((current) => {
      const first = current[0];
      if (first && !first.description.trim()) {
        return [{ ...first, description: service.name, price }, ...current.slice(1)];
      }
      return [{ ...NEW_LINE(Date.now()), description: service.name, price }, ...current];
    });
    if (!title.trim()) setTitle(service.name);
  }

  const parsed = lines.map((line) => {
    const quantity = Number(line.quantity);
    const cents = parsePriceToCents(line.price);
    return {
      description: line.description.trim(),
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 0,
      unitPriceCents: cents ?? 0,
      priceOk: cents !== null,
    };
  });
  const totalCents = parsed.reduce(
    (sum, line) => sum + lineTotalCents(line.quantity, line.unitPriceCents),
    0,
  );

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError(QUOTE_REFUSED.noTitle);
      return;
    }
    const kept = parsed.filter((line) => line.description.length > 0);
    if (kept.length === 0) {
      setError(QUOTE_REFUSED.noLine);
      return;
    }
    if (parsed.some((line) => !line.priceOk)) {
      setError(QUOTE_REFUSED.badPrice);
      return;
    }
    if (parsed.some((line) => line.quantity < 1)) {
      setError(QUOTE_REFUSED.badQuantity);
      return;
    }

    const payload: QuoteLineInput[] = kept.map((line) => ({
      description: line.description,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
    }));

    const input = {
      title,
      contactId: person?.id ?? null,
      serviceId: serviceId || null,
      validUntil,
      note: note.trim() ? note : null,
      lines: payload,
    };

    setPending(true);
    const loadingId = toast.show({
      type: "loading",
      title: "Saving the quote...",
      duration: null,
    });
    try {
      const result = initial
        ? await updateQuoteAction(initial.id, input, initial.updatedAt)
        : await createQuoteAction(input);
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success("Quote saved as a draft");
      if (initial) {
        router.push(`/quotes/${initial.id}`);
        router.refresh();
      } else {
        router.push(`/quotes/${result.id}`);
      }
    } catch {
      const message =
        "The quote was not saved. Reload the page and try again. If it keeps happening, contact pr-axis.";
      setError(message);
      toast.error("Not saved", message);
    } finally {
      if (loadingId) toast.dismiss(loadingId);
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Card>
        <CardHeader title="Who and what" description="A quote is for one person and one job." />
        <CardBody className="grid gap-4 border-t border-hairline sm:grid-cols-2">
          <Input
            label="Title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Brakes and discs"
            maxLength={200}
            required
          />
          <SearchablePicker
            label="Person"
            placeholder="Choose a person"
            value={person}
            load={searchQuotePeople}
            onSelect={setPerson}
            hint="Optional. The person the quote is for."
          />
          <Select
            label="Service"
            value={serviceId}
            options={[NO_SERVICE, ...services.map((row) => ({ value: row.id, label: row.name }))]}
            onChange={chooseService}
            hint="Optional. It fills the first line with its name and price."
          />
          <DateInput
            label="Valid until"
            value={(validUntil ?? undefined) as ISODateString | undefined}
            onChange={(value) => setValidUntil(value ?? null)}
          />
          <div className="sm:col-span-2">
            <Textarea
              label="Note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What the price includes, or what you need before you start"
              maxLength={2000}
            />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Lines"
          description="Each line is one piece of work. The total follows the lines."
          action={
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setLines((current) => [...current, NEW_LINE(Date.now())])}
            >
              Add line
            </Button>
          }
        />
        <CardBody className="space-y-4 border-t border-hairline">
          {lines.map((line, index) => {
            const quantity = Number(line.quantity);
            const cents = parsePriceToCents(line.price);
            const lineTotal =
              Number.isFinite(quantity) && quantity > 0 && cents !== null
                ? lineTotalCents(quantity, cents)
                : 0;
            return (
              <div key={line.key} className="grid gap-3 sm:grid-cols-[1fr_7rem_9rem_auto]">
                <Input
                  label={index === 0 ? "Line" : `Line ${index + 1}`}
                  value={line.description}
                  onChange={(event) => patchLine(line.key, { description: event.target.value })}
                  placeholder="Front brake pads"
                  maxLength={200}
                />
                <Input
                  label="Quantity"
                  value={line.quantity}
                  onChange={(event) => patchLine(line.key, { quantity: event.target.value })}
                  inputMode="decimal"
                  maxLength={8}
                />
                <Input
                  label="Unit price"
                  value={line.price}
                  onChange={(event) => patchLine(line.key, { price: event.target.value })}
                  placeholder="25.00"
                  inputMode="decimal"
                  maxLength={20}
                />
                <div className="flex items-end justify-between gap-2 pb-1">
                  <span className="text-sm text-muted">{quotePriceWords(lineTotal, currency)}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    iconOnly
                    aria-label={`Remove line ${index + 1}`}
                    icon={<Trash2 className="size-4" />}
                    onClick={() =>
                      setLines((current) =>
                        current.length === 1 ? current : current.filter((row) => row.key !== line.key),
                      )
                    }
                  />
                </div>
              </div>
            );
          })}

          <p className="border-t border-hairline pt-3 text-base font-semibold text-ink">
            Total {quoteTotalWords(totalCents, currency)}
          </p>

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Saving" : "Save as draft"}
            </Button>
            <p className="text-xs text-muted">The quote stays a draft until you mark it sent.</p>
          </div>
        </CardBody>
      </Card>
    </form>
  );
}
