"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { SearchablePicker } from "@/components/shared/SearchablePicker";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import {
  createCompanyAction,
  createContactInlineAction,
  createOpportunityAction,
  deleteOpportunityAction,
  setOpportunityArchivedAction,
  setContactCompanyAction,
  searchOpportunityContacts,
  searchOpportunityCompanies,
  updateOpportunityAction,
} from "@/app/(client)/pipeline/actions";
import type { OpportunityCard, PipelineStage } from "@/lib/db/types";
import { formatMoney } from "@/lib/utils/money";
import { toastFailed } from "@/lib/toast";

type CompanyChoice = { id: string; label: string };
type ContactChoice = { id: string; label: string; description?: string; company: CompanyChoice | null };
const NEW_CONTACT: ContactChoice = { id: "__new", label: "New contact", company: null };
const NO_COMPANY: CompanyChoice = { id: "", label: "No company" };

/**
 * One form for a new card and an edited one, so the fields cannot drift. A
 * company is created or picked here because this is where it is used.
 */
export function OpportunityDialog({
  open,
  onClose,
  pipelineId,
  stages,
  currency,
  opportunity,
  initialStageId,
  followUp,
}: {
  open: boolean;
  onClose: () => void;
  pipelineId: string;
  stages: PipelineStage[];
  currency: string | null;
  opportunity?: OpportunityCard | null;
  initialStageId?: string;
  followUp?: React.ReactNode;
}) {
  const toast = useToast();
  const router = useRouter();
  const editing = Boolean(opportunity);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [title, setTitle] = useState(opportunity?.title ?? "");
  const [stageId, setStageId] = useState(
    opportunity?.stage_id ?? initialStageId ?? stages[0]?.id ?? "",
  );
  const [contactChoice, setContactChoice] = useState<ContactChoice | null>(opportunity ? {
    id: opportunity.contact_id,
    label: opportunity.contact.name,
    company: opportunity.contact.company && { id: opportunity.contact.company.id, label: opportunity.contact.company.name },
  } : null);
  const [newContactName, setNewContactName] = useState("");
  const [newContactPhone, setNewContactPhone] = useState("");
  const [company, setCompany] = useState<CompanyChoice | null>(contactChoice?.company ?? null);
  const [newCompanyName, setNewCompanyName] = useState("");
  const [amount, setAmount] = useState<number | null>(
    opportunity?.value_original_amount ?? null,
  );
  const [currencyCode, setCurrencyCode] = useState(
    opportunity?.value_original_currency ?? currency ?? "",
  );
  const [rate, setRate] = useState<number | null>(
    opportunity?.value_exchange_rate != null && opportunity.value_exchange_rate !== 1
      ? opportunity.value_exchange_rate
      : null,
  );
  const [tags, setTags] = useState((opportunity?.tags ?? []).join(", "));
  const [expectedCloseDate, setExpectedCloseDate] = useState(
    opportunity?.expected_close_date ?? "",
  );
  const [notes, setNotes] = useState(opportunity?.notes ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsRate =
    currency !== null &&
    currencyCode.trim().length === 3 &&
    currencyCode.trim().toUpperCase() !== currency.toUpperCase();
  const converted =
    needsRate && amount != null && rate != null && amount > 0 && rate > 0
      ? amount * rate
      : null;

  async function submit() {
    if (!contactChoice) return;
    setPending(true);
    setError(null);
    try {
      let contactId = contactChoice.id;
      let contactName = contactChoice.label;
      if (contactChoice.id === NEW_CONTACT.id) {
        const created = await createContactInlineAction(newContactName, newContactPhone);
        if (created.error || !created.contact) {
          setError(created.error ?? "The contact could not be saved. Check the name and phone.");
          return;
        }
        contactId = created.contact.id;
        contactName = created.contact.name;
        setContactChoice({ id: contactId, label: created.contact.name, company: null });
      }

      let linkedCompany = company?.id ?? "";
      if (newCompanyName.trim()) {
        const company = await createCompanyAction({ name: newCompanyName });
        if (company.error || !company.company) {
          setError(company.error ?? "The company could not be saved.");
          return;
        }
        linkedCompany = company.company.id;
      }

      const linkResult = linkedCompany
        ? await setContactCompanyAction(contactId, linkedCompany)
        : await setContactCompanyAction(contactId, null);
      if (linkResult.error) {
        setError(linkResult.error);
        return;
      }

      const payload = {
        pipelineId,
        stageId,
        contactId,
        title,
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        expectedCloseDate: expectedCloseDate || null,
        notes: notes.trim() || null,
        value: {
          amount,
          currency: currencyCode.trim() || null,
          rate: needsRate ? rate : null,
        },
      };

      const result = editing
        ? await updateOpportunityAction({ ...payload, id: opportunity!.id })
        : await createOpportunityAction(payload);

      if (result.error) {
        setError(result.error);
        toast.show(toastFailed(editing ? "update the opportunity" : "create the opportunity", result.error));
        return;
      }

      toast.success(
        editing ? "Opportunity updated" : "Opportunity created",
        editing ? `${title} was updated.` : `${title} was added to ${contactName}.`,
      );
      router.refresh();
      onClose();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? "Edit opportunity" : "New opportunity"}
      description="A card is a deal linked to a contact. The company is optional."
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={pending || !title.trim() || !stageId || !contactChoice}>
            {pending ? "Saving" : editing ? "Save changes" : "Create opportunity"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input
          label="Title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Kitchen remodel"
          maxLength={200}
          required
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Stage"
            options={stages.map((stage) => ({ value: stage.id, label: stage.name }))}
            value={stageId}
            onChange={setStageId}
          />
          <DateInput
            label="Expected close"
            value={(expectedCloseDate || undefined) as ISODateString | undefined}
            onChange={(value) => setExpectedCloseDate(value ?? "")}
            hasClear
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <SearchablePicker
            label="Contact"
            placeholder="Select contact"
            value={contactChoice}
            load={searchOpportunityContacts}
            onSelect={option => {
              setContactChoice(option);
              setCompany(option.company);
            }}
            footer={close => (
              <Button variant="ghost" size="sm" className="w-full justify-start" icon={<UserPlus className="size-4" aria-hidden />} type="button" onClick={() => {
                setContactChoice(NEW_CONTACT);
                setCompany(null);
                close();
              }}>
                New contact
              </Button>
            )}
          />
          <SearchablePicker
            label="Company"
            placeholder="No company"
            value={newCompanyName.trim() ? null : company}
            load={searchOpportunityCompanies}
            emptyOption={NO_COMPANY}
            onSelect={setCompany}
            hint="Changing this links the company to the contact."
          />
        </div>

        {contactChoice?.id === NEW_CONTACT.id ? (
          <section className="grid min-w-0 gap-3">
            <Input
              label="New contact name"
              value={newContactName}
              onChange={(event) => setNewContactName(event.target.value)}
              placeholder="Full name"
              required
            />
            <PhoneInput
              label="New contact phone"
              value={newContactPhone}
              onChange={setNewContactPhone}
              placeholder="+1 555 010 2030"
              required
            />
          </section>
        ) : null}

        <Input
          label="New company name"
          value={newCompanyName}
          onChange={(event) => setNewCompanyName(event.target.value)}
          placeholder="Only if it is not in the list"
          hint="A company with the same name is reused rather than duplicated."
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <NumberInput
            label="Value"
            min={0}
            step={0.01}
            value={amount}
            onChange={setAmount}
            placeholder="0.00"
            hasClear
          />
          <Input
            label="Currency"
            value={currencyCode}
            onChange={(event) => setCurrencyCode(event.target.value.toUpperCase())}
            placeholder="USD"
            maxLength={3}
            hint={currency ? `Board totals use ${currency}.` : "Set the board currency in Manage pipelines."}
          />
          {needsRate ? (
            <NumberInput
              label={`Rate to ${currency}`}
              min={0}
              step={0.000001}
              value={rate}
              onChange={setRate}
              placeholder="1.00"
              description={
                converted != null
                  ? `${formatMoney(converted, currency)} on the board.`
                  : "No rate yet, so the card stays out of totals."
              }
            />
          ) : null}
        </div>

        <Input
          label="Tags"
          value={tags}
          onChange={(event) => setTags(event.target.value)}
          placeholder="urgent, repeat"
          hint="Separate tags with a comma."
        />

        <Textarea
          label="Notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Anything worth remembering about this deal."
        />

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        {editing ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
            <Button
              size="sm"
              variant="ghost"
              disabled={archiving}
              onClick={async () => {
                setArchiving(true);
                const archived = !opportunity?.archived_at;
                const result = await setOpportunityArchivedAction(opportunity!.id, archived);
                setArchiving(false);
                if (result.error) {
                  setError(result.error);
                  return;
                }
                toast.success(
                  archived ? "Opportunity archived" : "Opportunity restored",
                  archived
                    ? `${opportunity!.title} moved to Archived.`
                    : `${opportunity!.title} is back on the board.`,
                );
                router.refresh();
                onClose();
              }}
            >
              {opportunity?.archived_at ? "Restore" : "Archive"}
            </Button>
            {opportunity?.archived_at ? (
              <Button size="sm" variant="danger" onClick={() => setConfirmDelete(true)}>
                Delete permanently
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {followUp}
    </Modal>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this opportunity?"
        description="The card and its value are removed for good. The contact, its company and its other opportunities are not changed."
        confirmLabel="Delete opportunity"
        onConfirm={async () => {
          const result = await deleteOpportunityAction(opportunity!.id);
          if (result.error) {
            setError(result.error);
            return;
          }
          toast.success("Opportunity deleted", `${opportunity!.title} was deleted.`);
          router.refresh();
          onClose();
        }}
      />
    </>
  );
}
