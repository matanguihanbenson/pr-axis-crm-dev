import { readFileSync } from "node:fs";
import { SQL } from "bun";

/**
 * Env-file parsers stop at an unquoted # in the URL, so fall back to the raw
 * line. A loaded value without an @ is a truncated one.
 */
export function databaseUrlFromEnv() {
  const loaded = process.env.DATABASE_URL;
  if (loaded && loaded.includes("@")) return loaded;
  try {
    const line = readFileSync(".env.local", "utf8")
      .split(/\r?\n/)
      .find((entry) => entry.startsWith("DATABASE_URL="));
    const value = line?.slice("DATABASE_URL=".length).trim();
    return value?.replace(/^(['"])(.*)\1$/, "$2");
  } catch {
    return undefined;
  }
}

/**
 * One connection for the tables PostgREST does not expose to the app, such as
 * audit_log. The credentials are percent-encoded because the password can hold
 * # and @, which a raw URL reads as a fragment or userinfo.
 */
export function connectDatabase(url) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const parts = url.match(/^(postgres(?:ql)?):\/\/(.*)@([^@]+)$/);
  if (!parts) throw new Error("DATABASE_URL must be postgres://user:password@host");
  const credentials = parts[2];
  const separator = credentials.indexOf(":");
  return new SQL(
    `${parts[1]}://${encodeURIComponent(credentials.slice(0, separator))}:${encodeURIComponent(
      credentials.slice(separator + 1),
    )}@${parts[3]}`,
  );
}
