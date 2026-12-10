"use server";

import { AppError } from ".";
import { logPageFailure, type PageFailure } from "./page";

/**
 * The route error boundary runs on the client, so it reports the crash here.
 * The response is the only thing the boundary may say about the log.
 */
export async function logPageCrashAction(input: {
  message?: string;
  digest?: string;
}): Promise<PageFailure> {
  const error = new AppError("CRM_PAGE_LOAD_FAILED", {
    detail: { digest: input.digest ?? null, thrown: input.message ?? null },
  });
  return logPageFailure(error);
}
