/**
 * Sign-in records keep only a coarse network prefix so a full address is
 * never written down. IPv4 keeps the first three octets, IPv6 the first three
 * groups. An unknown or unparseable address is stored as nothing.
 */
export function coarseIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const value = ip.trim();
  if (!value || value === "unknown") return null;

  const v4 = value.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const octets = [v4[1], v4[2], v4[3], v4[4]].map(Number);
    if (octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
    return `${octets[0]}.${octets[1]}.${octets[2]}.0/24`;
  }

  const clean = value.replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (!clean.includes(":")) return null;
  const head = clean.split("::")[0] || clean;
  const groups = head.split(":").filter((part) => /^[0-9a-fA-F]{1,4}$/.test(part)).slice(0, 3);
  if (groups.length === 0) return null;
  return `${groups.map((part) => part.toLowerCase()).join(":")}::/48`;
}
