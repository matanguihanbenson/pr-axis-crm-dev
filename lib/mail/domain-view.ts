import type { DomainRecord } from "./domain";
import type { SendingDomainRow, SendingDomainState } from "@/lib/db/mail-domains";

export type SendingDomainView = {
  domain: string;
  state: SendingDomainState;
  spf: boolean;
  dkim: boolean;
  dmarc: boolean;
  lastError: string | null;
  lastCheckedAt: string | null;
  verifiedAt: string | null;
  canSend: boolean;
  records: DomainRecord[];
};

export function toSendingDomainView(input: {
  row: SendingDomainRow;
  records: DomainRecord[];
  canSend: boolean;
}): SendingDomainView {
  const { row } = input;
  return {
    domain: row.domain,
    state: row.state,
    spf: row.spf_ok,
    dkim: row.dkim_ok,
    dmarc: row.dmarc_ok,
    lastError: row.last_error,
    lastCheckedAt: row.last_checked_at,
    verifiedAt: row.verified_at,
    canSend: input.canSend,
    records: input.records,
  };
}
