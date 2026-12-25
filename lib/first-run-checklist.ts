export type FirstRunStepKey =
  | "first_client"
  | "first_invoice"
  | "payments"
  | "business_details";

export type FirstRunStep = {
  key: FirstRunStepKey;
  title: string;
  purpose: string;
  href: string;
  done: boolean;
};

export const FIRST_RUN_CHECKLIST_COPY = {
  title: "Set up your business",
  description: "Four steps to get started. Each step opens the page where you do it.",
  done: "Done",
  hide: "Hide this",
  hideFailed: "The checklist could not be hidden. Try again.",
} as const;

export const FIRST_RUN_STEP_COPY: ReadonlyArray<
  Pick<FirstRunStep, "key" | "title" | "purpose" | "href">
> = [
  {
    key: "first_client",
    title: "Add your first client",
    purpose: "Save someone you work with.",
    href: "/contacts",
  },
  {
    key: "first_invoice",
    title: "Create your first invoice",
    purpose: "Bill a client for your work.",
    href: "/invoices",
  },
  {
    key: "payments",
    title: "Connect your payments",
    purpose: "Add your payment provider key.",
    href: "/settings/integrations",
  },
  {
    key: "business_details",
    title: "Set up your business details",
    purpose: "Add your business name, logo and currency.",
    href: "/settings?tab=business",
  },
];

export type FirstRunChecklistRaw = {
  client_count?: number | string | null;
  invoice_count?: number | string | null;
  has_payment_key?: boolean | null;
  business_name?: string | null;
  currency_code?: string | null;
  hidden?: boolean | null;
};

export type FirstRunChecklist = {
  steps: FirstRunStep[];
  done: number;
  total: number;
  allDone: boolean;
  established: boolean;
  hidden: boolean;
  visible: boolean;
};

function positiveCount(value: unknown): number {
  const count = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

/**
 * Turns one tenant-scoped summary into the four rows and whether the card may
 * show. Data decides a Done row every time; a business that already has a
 * client and an invoice is past the first-run card and never sees it.
 */
export function buildFirstRunChecklist(raw: FirstRunChecklistRaw): FirstRunChecklist {
  const clientCount = positiveCount(raw.client_count);
  const invoiceCount = positiveCount(raw.invoice_count);
  const hasPaymentKey = raw.has_payment_key === true;
  const hasBusinessName = Boolean(raw.business_name?.trim());
  const hasCurrency = Boolean(raw.currency_code?.trim());

  const doneByKey: Record<FirstRunStepKey, boolean> = {
    first_client: clientCount > 0,
    first_invoice: invoiceCount > 0,
    payments: hasPaymentKey,
    business_details: hasBusinessName && hasCurrency,
  };

  const steps = FIRST_RUN_STEP_COPY.map((step) => ({
    ...step,
    done: doneByKey[step.key],
  }));
  const done = steps.filter((step) => step.done).length;
  const allDone = done === steps.length;
  const established = doneByKey.first_client && doneByKey.first_invoice;
  const hidden = raw.hidden === true;

  return {
    steps,
    done,
    total: steps.length,
    allDone,
    established,
    hidden,
    visible: !hidden && !allDone && !established,
  };
}
