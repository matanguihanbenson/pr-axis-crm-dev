import { isIP } from "node:net";

/**
 * SEC-103 and SEC-304. One caller must not get a fresh budget, or a fresh
 * failed-attempt count, by writing its own address a different way. The same
 * host is written as an IPv4 or IPv6 form, in either case, with or without a
 * port, a zone, brackets, or leading zeros. Every form collapses to one key.
 */
export function canonicalAddress(raw: string | null | undefined): string {
  let value = (raw ?? "").trim().toLowerCase();
  if (!value) return "unknown";

  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    if (end > 0) value = value.slice(1, end);
  } else {
    const withPort = value.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
    if (withPort?.[1]) value = withPort[1];
  }

  const zone = value.indexOf("%");
  if (zone >= 0) value = value.slice(0, zone);
  if (!value) return "unknown";

  const mapped = value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped?.[1]) {
    const four = canonicalIpv4(mapped[1]);
    if (four) return four;
  }

  if (value.includes(".")) return canonicalIpv4(value) ?? value;
  if (value.includes(":")) return canonicalIpv6(value);
  return value;
}

function canonicalIpv4(value: string): string | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const numbers = parts.map((part) => Number(part));
  if (numbers.some((number) => !Number.isInteger(number) || number < 0 || number > 255)) {
    return null;
  }
  return numbers.join(".");
}

function expandGroup(group: string): string[] {
  if (!group.includes(".")) return [group];
  const four = canonicalIpv4(group);
  if (!four) return [group];
  const [a = 0, b = 0, c = 0, d = 0] = four.split(".").map(Number);
  return [((a << 8) | b).toString(16), ((c << 8) | d).toString(16)];
}

function canonicalIpv6(value: string): string {
  if (isIP(value) !== 6) return value;

  const [head, tail] = value.split("::");
  const groups: string[] = [];
  for (const group of head ? head.split(":").filter(Boolean) : []) {
    groups.push(...expandGroup(group));
  }

  if (value.includes("::")) {
    const rest: string[] = [];
    for (const group of tail ? tail.split(":").filter(Boolean) : []) {
      rest.push(...expandGroup(group));
    }
    const zeros = 8 - groups.length - rest.length;
    for (let index = 0; index < zeros; index += 1) groups.push("0");
    groups.push(...rest);
  } else {
    for (const group of tail ? tail.split(":").filter(Boolean) : []) {
      groups.push(...expandGroup(group));
    }
  }

  const hex = groups.map((group) => Number.parseInt(group, 16).toString(16));

  let start = -1;
  let length = 0;
  let currentStart = -1;
  let currentLength = 0;
  hex.forEach((group, index) => {
    if (group === "0") {
      if (currentStart < 0) currentStart = index;
      currentLength += 1;
      if (currentLength > length) {
        length = currentLength;
        start = currentStart;
      }
    } else {
      currentStart = -1;
      currentLength = 0;
    }
  });

  if (length > 1) {
    return `${hex.slice(0, start).join(":")}::${hex.slice(start + length).join(":")}`;
  }
  return hex.join(":");
}
