/**
 * The tenant code is the local part of the inbound address: `acme@mail...`
 * names the tenant with slug `acme`. An address with no valid code resolves to
 * no tenant, and the route stores it as failed.
 */
export function tenantCodeFromAddress(address: string): string | null {
  const at = address.indexOf("@");
  if (at <= 0) return null;

  const code = address.slice(0, at).trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{0,63}$/.test(code) ? code : null;
}

export type AddressFailure =
  | "empty"
  | "newline"
  | "non_ascii"
  | "comma"
  | "colon"
  | "display_name"
  | "angle_bracket"
  | "whitespace"
  | "second_address"
  | "local"
  | "domain"
  | "too_long"
  | "name_newline"
  | "name_non_ascii"
  | "name_character";

export type CheckedAddress =
  | { ok: true; value: string }
  | { ok: false; reason: AddressFailure };

const LOCAL = /^[A-Za-z0-9](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9])?$/;
const DOMAIN =
  /^(?=.{1,253}$)([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;

/**
 * A strict mailbox. A bare address only: a display name, a second address, a
 * separator or any non-ASCII character is refused, not cleaned. A refused
 * address never reaches a header.
 */
export function checkAddress(input: unknown): CheckedAddress {
  if (typeof input !== "string" || input === "") {
    return { ok: false, reason: "empty" };
  }

  if (/[\r\n]/.test(input)) return { ok: false, reason: "newline" };
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(input) || /[^\x00-\x7F]/.test(input)) {
    return { ok: false, reason: "non_ascii" };
  }
  if (input.includes('"')) return { ok: false, reason: "display_name" };
  if (input.includes(",")) return { ok: false, reason: "comma" };
  if (input.includes(":")) return { ok: false, reason: "colon" };
  if (/[<>]/.test(input)) return { ok: false, reason: "angle_bracket" };
  if (/\s/.test(input)) return { ok: false, reason: "whitespace" };
  if (input.length > 254) return { ok: false, reason: "too_long" };

  const parts = input.split("@");
  if (parts.length !== 2) return { ok: false, reason: "second_address" };

  const local = parts[0] ?? "";
  const domain = parts[1] ?? "";
  if (
    local.length === 0 ||
    local.length > 64 ||
    !LOCAL.test(local) ||
    local.includes("..")
  ) {
    return { ok: false, reason: "local" };
  }
  if (!DOMAIN.test(domain)) return { ok: false, reason: "domain" };

  return { ok: true, value: input };
}

/**
 * A reply address is `reply+<token>@our domain`. The local part is matched
 * without trusting the rest, so a malformed token is refused, not guessed.
 */
export function replyTokenFromAddress(address: string): {
  isReply: boolean;
  token: string | null;
} {
  const at = address.indexOf("@");
  if (at <= 0) return { isReply: false, token: null };
  const local = address.slice(0, at);
  if (!/^reply\+/i.test(local)) return { isReply: false, token: null };
  const token = local.slice("reply+".length).toLowerCase();
  return { isReply: true, token: /^[0-9a-f]{32}$/.test(token) ? token : null };
}

/**
 * `"Name" <address>`. The name is quoted and checked, so a comma, a colon, an
 * angle bracket, a quote, a line break or a non-ASCII character cannot break
 * out of it.
 */
export function formatAddress(
  address: unknown,
  displayName?: string | null,
): CheckedAddress {
  const checked = checkAddress(address);
  if (!checked.ok) return checked;
  if (displayName === undefined || displayName === null || displayName === "") {
    return checked;
  }

  if (/[\r\n]/.test(displayName)) return { ok: false, reason: "name_newline" };
  if (/[\x00-\x1F\x7F]/.test(displayName) || /[^\x00-\x7F]/.test(displayName)) {
    return { ok: false, reason: "name_non_ascii" };
  }
  if (/["\\<>(),:;]/.test(displayName)) {
    return { ok: false, reason: "name_character" };
  }

  return { ok: true, value: `"${displayName}" <${checked.value}>` };
}
