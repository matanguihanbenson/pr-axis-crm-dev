/** A payment that arrived in the range, with the client it came from. */
export type RangePayment = {
  contactId: string | null;
  companyId: string | null;
  clientName: string | null;
  paidOn: string;
  dueDate: string;
  amountCents: number;
  currency: string;
};

/** The whole client address for a payment, so a name can open its page. */
export type ClientHref = {
  kind: "contact" | "company";
  id: string;
};

export function clientHref(payment: Pick<RangePayment, "contactId" | "companyId">): ClientHref | null {
  if (payment.contactId) return { kind: "contact", id: payment.contactId };
  if (payment.companyId) return { kind: "company", id: payment.companyId };
  return null;
}

export function clientPath(href: ClientHref | null): string | null {
  if (!href) return null;
  return href.kind === "company" ? `/companies/${href.id}` : `/contacts/${href.id}`;
}
