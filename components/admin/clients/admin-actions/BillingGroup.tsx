"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  changeTenantPlanAction,
  markInvoicePaidAction,
  previewTenantPlanAction,
  sendBillingPortalLinkAction,
  sendInvoiceCopyAction,
} from "@/app/(admin)/admin/clients/actions";
import { ActionPanel } from "@/components/admin/clients/admin-actions/ActionPanel";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import type { TenantPlan } from "@/lib/db/types";
import {
  formatAmount,
  INVOICE_STATUS_LABEL,
  INVOICE_TONE,
  PAYMENT_METHODS,
  type Invoice,
  type PaymentMethod,
} from "@/lib/invoices";
import { MODULES, planModuleIds } from "@/lib/modules";
import { PLANS, PLAN_LABEL } from "@/lib/plans";
import { TOAST_COPY, toastFailed } from "@/lib/toast";
import { formatDate } from "@/lib/utils/format";
import { ReceiptText } from "lucide-react";

export function BillingGroup({
  tenantId,
  businessName,
  plan,
  invoices,
  stripeConnected,
  hasBillingCustomer,
  enabledModuleIds,
}: {
  tenantId: string;
  businessName: string;
  plan: TenantPlan;
  invoices: Invoice[];
  stripeConnected: boolean;
  hasBillingCustomer: boolean;
  enabledModuleIds: string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyInvoice, setCopyInvoice] = useState<Invoice | null>(null);
  const [portalOpen, setPortalOpen] = useState(false);
  const [paidInvoice, setPaidInvoice] = useState<Invoice | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("Bank transfer");
  const [note, setNote] = useState("");
  const [planOpen, setPlanOpen] = useState(false);
  const [nextPlan, setNextPlan] = useState<TenantPlan>(plan);
  const [planPreview, setPlanPreview] = useState<{ confirmation: string | null; downgrade: boolean } | null>(null);
  const [previewPending, setPreviewPending] = useState(false);

  async function previewPlan(value: TenantPlan) {
    setPlanPreview(null);
    if (value === plan) return;
    setPreviewPending(true);
    const result = await previewTenantPlanAction({ tenantId, plan: value });
    setPreviewPending(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setPlanPreview({ confirmation: result.confirmation, downgrade: result.downgrade });
  }

  const currentModules = new Set(enabledModuleIds);
  const targetModules = new Set<string>(planModuleIds());
  const turningOn = MODULES.filter(
    (module) => targetModules.has(module.id) && !currentModules.has(module.id),
  );
  const turningOff = MODULES.filter(
    (module) => currentModules.has(module.id) && !targetModules.has(module.id),
  );

  async function run(
    work: () => Promise<{ error: string | null }>,
    done: () => void,
    action: string,
  ) {
    setError(null);
    setPending(true);
    const result = await work();
    setPending(false);
    if (result.error) {
      setError(result.error);
      toast.show(toastFailed(action, result.error));
      return;
    }
    done();
    router.refresh();
  }

  return (
    <ActionPanel
      icon={ReceiptText}
      title="Billing"
      description="Invoices, payments, and the client's plan."
      meta={
        <Badge tone={plan === "full_automate" ? "ok" : "neutral"}>{PLAN_LABEL[plan]}</Badge>
      }
    >

      {invoices.length === 0 ? (
        <EmptyState compact icon={ReceiptText} title="No invoices yet." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="border-b border-hairline px-2 py-1.5">Invoice</th>
                <th className="border-b border-hairline px-2 py-1.5">Amount</th>
                <th className="border-b border-hairline px-2 py-1.5">Status</th>
                <th className="border-b border-hairline px-2 py-1.5">Due</th>
                <th className="border-b border-hairline px-2 py-1.5">Paid</th>
                <th className="border-b border-hairline px-2 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {invoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td className="border-b border-hairline px-2 py-2 font-mono text-xs text-ink">
                    {invoice.number}
                  </td>
                  <td className="border-b border-hairline px-2 py-2 text-ink">
                    {formatAmount(invoice.amount, invoice.currency)}
                  </td>
                  <td className="border-b border-hairline px-2 py-2">
                    <Badge tone={INVOICE_TONE[invoice.status]}>
                      {INVOICE_STATUS_LABEL[invoice.status]}
                    </Badge>
                  </td>
                  <td className="border-b border-hairline px-2 py-2 text-muted">
                    {formatDate(invoice.due_date)}
                  </td>
                  <td className="border-b border-hairline px-2 py-2 text-muted">
                    {invoice.paid_at ? formatDate(invoice.paid_at) : "Not paid"}
                  </td>
                  <td className="border-b border-hairline px-2 py-2">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setCopyInvoice(invoice)}>
                        Send copy
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={invoice.status === "paid" || pending}
                        onClick={() => {
                          setError(null);
                          setNote("");
                          setMethod("Bank transfer");
                          setPaidInvoice(invoice);
                        }}
                      >
                        Mark as paid
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={!hasBillingCustomer || !stripeConnected || pending}
          onClick={() => {
            setError(null);
            setPortalOpen(true);
          }}
        >
          Send billing portal link
        </Button>
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => {
            setNextPlan(plan);
            setPlanPreview(null);
            setError(null);
            setPlanOpen(true);
          }}
        >
          Change plan
        </Button>
      </div>

      {!hasBillingCustomer || !stripeConnected ? (
        <p className="text-xs text-muted">
          {hasBillingCustomer
            ? "Connect Stripe for this client before sending the portal link."
            : stripeConnected
              ? "This client has no billing customer yet, so there is no portal to send. The button turns on once a billing customer exists for the client."
              : "Connect Stripe for this client first. The client also needs a billing customer before a portal link can be sent."}
        </p>
      ) : null}

      {error && !copyInvoice && !portalOpen && !paidInvoice && !planOpen ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={copyInvoice !== null}
        title="Send an invoice copy?"
        description={`Send a copy of invoice ${copyInvoice?.number ?? ""} to the client's contact email?`}
        confirmLabel="Send copy"
        destructive={false}
        onClose={() => setCopyInvoice(null)}
        onConfirm={() =>
          copyInvoice
            ? run(
                async () => {
                  const result = await sendInvoiceCopyAction({
                    tenantId,
                    invoiceId: copyInvoice.id,
                  });
                  if (!result.error && result.email) {
                    toast.show(TOAST_COPY.invoiceCopySent(result.email));
                  }
                  return { error: result.error };
                },
                () => setCopyInvoice(null),
                "send the invoice copy",
              )
            : undefined
        }
      />

      <ConfirmDialog
        open={portalOpen}
        title="Send the billing portal link?"
        description="Send the billing portal link to the client? They can update their own payment method there. We never see their card details."
        confirmLabel="Send link"
        destructive={false}
        onClose={() => setPortalOpen(false)}
        onConfirm={() =>
          run(
            async () => {
              const result = await sendBillingPortalLinkAction(tenantId);
              if (!result.error && result.email) {
                toast.show(TOAST_COPY.billingPortalLinkSent(result.email));
              }
              return { error: result.error };
            },
            () => setPortalOpen(false),
            "send the billing portal link",
          )
        }
      />

      <Modal
        open={paidInvoice !== null}
        onClose={() => setPaidInvoice(null)}
        title="Mark the invoice as paid"
        description={`Invoice ${paidInvoice?.number ?? ""}. It was paid outside Stripe, so record how.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPaidInvoice(null)} disabled={pending}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={pending}
              onClick={() =>
                paidInvoice
                  ? run(
                      async () => {
                        const result = await markInvoicePaidAction({
                          tenantId,
                          invoiceId: paidInvoice.id,
                          method,
                          note: note.trim() || undefined,
                        });
                        if (!result.error && result.number) {
                          toast.show(TOAST_COPY.invoiceMarkedPaid(result.number));
                        }
                        return { error: result.error };
                      },
                      () => setPaidInvoice(null),
                      "mark the invoice paid",
                    )
                  : undefined
              }
            >
              {pending ? "Saving" : "Mark as paid"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="Payment method"
            value={method}
            onChange={(value) => setMethod(value as PaymentMethod)}
            options={PAYMENT_METHODS.map((value) => ({ value, label: value }))}
          />
          <Input
            label="Note (optional)"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={planOpen}
        onClose={() => setPlanOpen(false)}
        title="Change the plan"
        description={`${businessName} is on ${PLAN_LABEL[plan]}. The fee will update once the platform fee is decided.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPlanOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={pending || previewPending || nextPlan === plan}
              onClick={() =>
                run(
                  async () => {
                    const result = await changeTenantPlanAction({ tenantId, plan: nextPlan });
                    if (!result.error) {
                      toast.show(TOAST_COPY.planChanged(businessName, PLAN_LABEL[nextPlan]));
                    }
                    return { error: result.error };
                  },
                  () => setPlanOpen(false),
                  "change the plan",
                )
              }
            >
              {pending ? "Saving" : "Change plan"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="New plan"
            value={nextPlan}
            onChange={(value) => {
              const chosen = value as TenantPlan;
              setNextPlan(chosen);
              void previewPlan(chosen);
            }}
            options={PLANS}
          />
          {planPreview?.downgrade && planPreview.confirmation ? (
            <p className="text-sm font-medium text-ink">{planPreview.confirmation}</p>
          ) : null}
          <div className="space-y-1 text-xs text-muted">
            {nextPlan === plan ? (
              <p>Choose a different plan to see the module changes.</p>
            ) : (
              <>
                <p>
                  Modules that turn on:{" "}
                  {turningOn.length > 0 ? turningOn.map((module) => module.name).join(", ") : "none"}.
                </p>
                <p>
                  Modules that turn off:{" "}
                  {turningOff.length > 0 ? turningOff.map((module) => module.name).join(", ") : "none"}.
                </p>
              </>
            )}
          </div>
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>
    </ActionPanel>
  );
}
