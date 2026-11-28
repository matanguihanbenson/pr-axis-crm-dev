/**
 * auth.sessions stores only the raw user agent, no device name and no
 * location, so the session list names the browser and the operating system and
 * nothing more. An unrecognised string says so rather than guessing.
 */
export function describeUserAgent(userAgent: string | null): string {
  if (!userAgent) return "Unknown browser";

  const browser =
    /Edg\//.test(userAgent)
      ? "Edge"
      : /OPR\//.test(userAgent)
        ? "Opera"
        : /Firefox\//.test(userAgent)
          ? "Firefox"
          : /Chrome\//.test(userAgent)
            ? "Chrome"
            : /Safari\//.test(userAgent)
              ? "Safari"
              : null;

  const system = /Windows/.test(userAgent)
    ? "Windows"
    : /iPhone|iPad/.test(userAgent)
      ? "iOS"
      : /Android/.test(userAgent)
        ? "Android"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : null;

  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? "Unknown browser";
}
