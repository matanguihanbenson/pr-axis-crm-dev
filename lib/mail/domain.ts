/**
 * A sending domain is the part after the @ in a business address, or the
 * website host. This is pure, so the address rules and the record values are
 * proved without DNS and without a provider.
 */

export type DomainFailure =
  | "empty"
  | "no_dot"
  | "invalid"
  | "too_long"
  | "non_ascii"
  | "free_mailbox"
  | "our_domain";

export type DomainResult =
  | { ok: true; domain: string }
  | { ok: false; reason: DomainFailure };

const FREE_MAILBOXES = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "gmx.com",
  "gmx.net",
  "mail.com",
  "yandex.com",
  "yandex.ru",
  "zoho.com",
  "fastmail.com",
  "hushmail.com",
  "tutanota.com",
]);

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD = /^[a-z]{2,63}$/;

function ourDomains(): string[] {
  const reply = process.env.MAIL_REPLY_DOMAIN?.trim().toLowerCase();
  const domains = new Set<string>();
  if (reply) {
    domains.add(reply);
    const dot = reply.indexOf(".");
    if (dot > 0) domains.add(reply.slice(dot + 1));
  }
  return [...domains];
}

/**
 * Accepts a bare domain, a website address with a scheme, a path and `www`,
 * and the domain of an email address. A free mailbox cannot be verified because
 * its owner cannot add a record to it.
 */
export function normalizeDomain(input: unknown): DomainResult {
  if (typeof input !== "string") return { ok: false, reason: "empty" };

  let value = input.trim().toLowerCase();
  if (value === "") return { ok: false, reason: "empty" };

  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  value = value.split("/")[0]?.split("?")[0]?.split("#")[0] ?? "";
  value = value.replace(/^www\./, "").replace(/\.$/, "");

  const at = value.lastIndexOf("@");
  if (at >= 0) value = value.slice(at + 1);
  value = value.replace(/^</, "").replace(/>$/, "");

  if (value === "") return { ok: false, reason: "empty" };
  if (/[^\x20-\x7e]/.test(value)) return { ok: false, reason: "non_ascii" };
  if (!value.includes(".")) return { ok: false, reason: "no_dot" };
  if (value.length > 253) return { ok: false, reason: "too_long" };

  const labels = value.split(".");
  if (labels.some((label) => !LABEL.test(label))) return { ok: false, reason: "invalid" };
  const topLabel = labels.at(-1);
  if (!topLabel || !TLD.test(topLabel)) return { ok: false, reason: "invalid" };

  if (FREE_MAILBOXES.has(value)) return { ok: false, reason: "free_mailbox" };

  if (
    ourDomains().some(
      (ours) => value === ours || value.endsWith(`.${ours}`),
    )
  ) {
    return { ok: false, reason: "our_domain" };
  }

  return { ok: true, domain: value };
}

export type DomainRecordKey = "spf" | "dkim" | "dmarc";

export type DomainRecord = {
  key: DomainRecordKey;
  type: "TXT";
  /** The full host name the client adds the record at. */
  name: string;
  value: string;
  /** One plain line that says what the record does. */
  purpose: string;
};

// Confirm these provider values in the Resend dashboard for the sending account
// before go-live. The DKIM public key and selector are per Resend account and
// come from mail_dkim_selector and mail_dkim_public_key in system_settings.
export const SPF_INCLUDE = "_spf.resend.com";
export const DMARC_VALUE = "v=DMARC1; p=none;";

export function sendingDomainRecords(
  domain: string,
  input: { dkimSelector: string; dkimPublicKey: string },
): DomainRecord[] {
  return [
    {
      key: "spf",
      type: "TXT",
      name: domain,
      value: `v=spf1 include:${SPF_INCLUDE} ~all`,
      purpose: "It allows our mail service to send mail for your domain.",
    },
    {
      key: "dkim",
      type: "TXT",
      name: `${input.dkimSelector}._domainkey.${domain}`,
      value: `v=DKIM1; k=rsa; p=${input.dkimPublicKey}`,
      purpose: "It proves that a message really came from your domain.",
    },
    {
      key: "dmarc",
      type: "TXT",
      name: `_dmarc.${domain}`,
      value: DMARC_VALUE,
      purpose: "It tells other mail servers what to do when a message fails the check.",
    },
  ];
}

export type DomainCheck = {
  spf: boolean;
  dkim: boolean;
  dmarc: boolean;
};

export type DomainOutcome = DomainCheck & {
  verified: boolean;
  missing: DomainRecordKey[];
};

const normaliseTxt = (value: string): string =>
  value.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * All three must pass. A missing or different value names its own record, so
 * the screen can say which one to add.
 */
export function evaluateDomainRecords(
  found: Record<DomainRecordKey, string[]>,
  input: { dkimPublicKey: string },
): DomainOutcome {
  const spf = found.spf.some((value) => {
    const text = normaliseTxt(value);
    return /^v=spf1\b/.test(text) && text.includes(`include:${SPF_INCLUDE}`);
  });
  const dkim = found.dkim.some((value) =>
    normaliseTxt(value).includes(`p=${input.dkimPublicKey.toLowerCase()}`),
  );
  const dmarc = found.dmarc.some((value) => /^v=dmarc1\b/.test(normaliseTxt(value)));

  const missing: DomainRecordKey[] = [];
  if (!spf) missing.push("spf");
  if (!dkim) missing.push("dkim");
  if (!dmarc) missing.push("dmarc");

  return { spf, dkim, dmarc, verified: missing.length === 0, missing };
}

/** A domain may send only when all three records pass. */
export function domainCanSend(state: string): boolean {
  return state === "verified";
}
