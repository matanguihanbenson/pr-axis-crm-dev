/**
 * The words of the contact page block that lists what one person still owes and
 * what is still waiting on them. No database call lives here.
 */

export const CONTACT_OPEN = {
  title: "Open from this person",
  description:
    "What this person still owes you, and the quotes you are waiting on from them, as of today.",
  invoices: "Invoices",
  quotes: "Quotes",
  empty: "Nothing open from this person.",
  emptyInvoices: "No invoice is past its due day.",
  emptyQuotes: "No quote is waiting for a reply.",
} as const;
