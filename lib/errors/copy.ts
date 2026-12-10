/** What a page may say about a failure: the row that exists, and its reference. */
export type PageFailure = { reference: string | null; logged: boolean };

export const PAGE_ERROR_TITLE = "This page did not load.";
export const PANEL_ERROR_TITLE = "This part of the page did not load.";

/**
 * The one line about the log. A reference appears only when a row was written,
 * and the page says the error was logged only when that write succeeded.
 */
export function failureEvidence(failure: PageFailure): string {
  if (!failure.reference) {
    return "If this keeps happening, open Support and tell us what you were doing.";
  }
  return `Reference ${failure.reference}.${failure.logged ? " The error was logged." : ""}`;
}

/** The detail only the admin side shows: the code, the thrown message, the digest. */
export function adminFailureDetail(code: string, message: string | null, digest: string | null): string {
  return [code, message, digest ? `digest ${digest}` : ""].filter(Boolean).join("\n");
}
