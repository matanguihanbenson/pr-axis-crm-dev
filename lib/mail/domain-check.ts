import "server-only";

import { resolveTxt } from "node:dns/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError, userMessage } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { getSystemSetting } from "@/lib/db/systemSettings";
import {
  claimDomainCheck,
  readSendingDomain,
  saveSendingDomain,
  storeDomainCheck,
  type SendingDomainRow,
} from "@/lib/db/mail-domains";
import {
  domainCanSend,
  evaluateDomainRecords,
  normalizeDomain,
  sendingDomainRecords,
  type DomainFailure,
  type DomainRecord,
  type DomainRecordKey,
} from "./domain";

export type TxtReader = {
  txt(name: string): Promise<string[]>;
};

export const nodeTxtReader: TxtReader = {
  async txt(name) {
    const rows = await resolveTxt(name);
    return rows.map((chunks) => chunks.join(""));
  },
};

export type AddDomainResult =
  | { ok: true; row: SendingDomainRow; records: DomainRecord[] }
  | {
      ok: false;
      reason: DomainFailure | "config" | "store";
      message: string;
    };

export type DomainCheckResult =
  | {
      ok: true;
      state: "verified" | "failed";
      spf: boolean;
      dkim: boolean;
      dmarc: boolean;
      missing: DomainRecordKey[];
    }
  | {
      ok: false;
      reason: "not_found" | "in_progress" | "dns" | "store";
      message: string;
    };

const addSchema = z.object({
  domain: z.string().trim().min(1).max(500),
});

function refusal(failure: DomainFailure): { reason: DomainFailure; message: string } {
  switch (failure) {
    case "free_mailbox":
      return { reason: failure, message: userMessage("CRM_MAIL_DOMAIN_FREE") };
    case "our_domain":
      return { reason: failure, message: userMessage("CRM_MAIL_DOMAIN_OURS") };
    default:
      return { reason: failure, message: userMessage("CRM_MAIL_DOMAIN_INVALID") };
  }
}

async function dkimSettings(): Promise<
  { ok: true; selector: string; publicKey: string } | { ok: false }
> {
  const selector = (await getSystemSetting("mail_dkim_selector"))?.trim() || "pr-axis";
  const publicKey = (await getSystemSetting("mail_dkim_public_key"))?.trim() || "";
  if (!publicKey) return { ok: false };
  return { ok: true, selector, publicKey };
}

export async function addSendingDomain(
  admin: SupabaseClient,
  tenantId: string,
  input: unknown,
): Promise<AddDomainResult> {
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: "empty", message: userMessage("CRM_MAIL_DOMAIN_INVALID") };
  }

  const domain = normalizeDomain(parsed.data.domain);
  if (!domain.ok) return { ok: false, ...refusal(domain.reason) };

  const key = await dkimSettings();
  if (!key.ok) {
    return {
      ok: false,
      reason: "config",
      message: userMessage("CRM_MAIL_DOMAIN_NOT_CONFIGURED"),
    };
  }

  const saved = await saveSendingDomain(admin, {
    tenantId,
    domain: domain.domain,
    dkimSelector: key.selector,
    dkimPublicKey: key.publicKey,
  });
  if (!saved.ok) {
    return {
      ok: false,
      reason: "store",
      message: userMessage("CRM_MAIL_DOMAIN_SAVE_FAILED"),
    };
  }

  return {
    ok: true,
    row: saved.data,
    records: sendingDomainRecords(saved.data.domain, {
      dkimSelector: saved.data.dkim_selector,
      dkimPublicKey: saved.data.dkim_public_key,
    }),
  };
}

export async function readSendingDomainView(
  admin: SupabaseClient,
  tenantId: string,
): Promise<
  | { row: SendingDomainRow; records: DomainRecord[]; canSend: boolean }
  | null
> {
  const row = await readSendingDomain(admin, tenantId);
  if (!row.ok || !row.data) return null;
  return {
    row: row.data,
    records: sendingDomainRecords(row.data.domain, {
      dkimSelector: row.data.dkim_selector,
      dkimPublicKey: row.data.dkim_public_key,
    }),
    canSend: domainCanSend(row.data.state),
  };
}

const MISSING_RECORD = new Set(["ENOTFOUND", "ENODATA"]);

function dnsCode(cause: unknown): string {
  if (typeof cause === "object" && cause !== null && "code" in cause) {
    const code = (cause as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return "dns_read_failed";
}

async function readRecord(
  reader: TxtReader,
  name: string,
): Promise<{ ok: true; values: string[] } | { ok: false; code: string }> {
  try {
    return { ok: true, values: await reader.txt(name) };
  } catch (cause) {
    const code = dnsCode(cause);
    if (MISSING_RECORD.has(code)) return { ok: true, values: [] };
    return { ok: false, code };
  }
}

/**
 * One press, one read. A hard DNS failure is stored as failed with its code and
 * is never a pass. All three records must match before the state is verified.
 */
export async function checkSendingDomain(
  admin: SupabaseClient,
  tenantId: string,
  options: { reader?: TxtReader; now?: Date } = {},
): Promise<DomainCheckResult> {
  const stored = await readSendingDomain(admin, tenantId);
  if (!stored.ok) return { ok: false, reason: "store", message: userMessage("CRM_MAIL_DOMAIN_SAVE_FAILED") };
  if (!stored.data) {
    return {
      ok: false,
      reason: "not_found",
      message: userMessage("CRM_MAIL_DOMAIN_NOT_VERIFIED"),
    };
  }

  const claimed = await claimDomainCheck(admin, tenantId);
  if (!claimed.ok) {
    return { ok: false, reason: "store", message: userMessage("CRM_MAIL_DOMAIN_SAVE_FAILED") };
  }
  if (!claimed.data) {
    return {
      ok: false,
      reason: "in_progress",
      message: userMessage("CRM_MAIL_DOMAIN_CHECKING"),
    };
  }

  const row = stored.data;
  const records = sendingDomainRecords(row.domain, {
    dkimSelector: row.dkim_selector,
    dkimPublicKey: row.dkim_public_key,
  });
  const reader = options.reader ?? nodeTxtReader;
  const now = options.now ?? new Date();

  const results = await Promise.all(
    records.map((record) => readRecord(reader, record.name)),
  );
  const spf = results[0]!;
  const dkim = results[1]!;
  const dmarc = results[2]!;
  const failed = [spf, dkim, dmarc].filter(
    (result): result is { ok: false; code: string } => !result.ok,
  );

  if (failed.length > 0) {
    const code = failed[0]!.code;
    await storeDomainCheck(admin, {
      tenantId,
      state: "failed",
      spf: false,
      dkim: false,
      dmarc: false,
      error: code,
      now,
    });
    await logHealthEvent(
      admin,
      new AppError("CRM_MAIL_DOMAIN_CHECK_FAILED", {
        detail: { stage: "mail-domain-check", domain: row.domain, dns: code },
      }),
      { tenantId, module: "mail" },
    );
    return {
      ok: false,
      reason: "dns",
      message: userMessage("CRM_MAIL_DOMAIN_CHECK_FAILED"),
    };
  }

  const outcome = evaluateDomainRecords(
    {
      spf: spf.ok ? spf.values : [],
      dkim: dkim.ok ? dkim.values : [],
      dmarc: dmarc.ok ? dmarc.values : [],
    },
    { dkimPublicKey: row.dkim_public_key },
  );

  const state = outcome.verified ? "verified" : "failed";
  const saved = await storeDomainCheck(admin, {
    tenantId,
    state,
    spf: outcome.spf,
    dkim: outcome.dkim,
    dmarc: outcome.dmarc,
    error: outcome.verified ? null : `missing:${outcome.missing.join(",")}`,
    now,
  });
  if (!saved.ok) {
    return { ok: false, reason: "store", message: userMessage("CRM_MAIL_DOMAIN_SAVE_FAILED") };
  }

  return {
    ok: true,
    state,
    spf: outcome.spf,
    dkim: outcome.dkim,
    dmarc: outcome.dmarc,
    missing: outcome.missing,
  };
}
