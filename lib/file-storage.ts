import "server-only";

import { AwsClient } from "aws4fetch";

export const FILE_SIGNED_URL_TTL_SECONDS = 300;

const ENV_NAMES = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
] as const;

export type FileStorageFailureReason = "not_configured" | "invalid_key" | "request_failed";

export type FileStorageResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: FileStorageFailureReason; status?: number };

export type FileStorageOptions = {
  fetcher?: typeof fetch;
  env?: Record<string, string | undefined>;
};

type StorageConfig = {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
};

/** Names only, never values, so a caller can log what is missing safely. */
export function missingFileStorageVars(
  env: Record<string, string | undefined> = process.env,
): string[] {
  return ENV_NAMES.filter((name) => !env[name]?.trim());
}

export function isFileStorageConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return missingFileStorageVars(env).length === 0;
}

function configFromEnv(env: Record<string, string | undefined>): StorageConfig | null {
  if (!isFileStorageConfigured(env)) return null;
  const accountId = env.R2_ACCOUNT_ID?.trim() ?? "";
  return {
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    accessKeyId: env.R2_ACCESS_KEY_ID?.trim() ?? "",
    secretAccessKey: env.R2_SECRET_ACCESS_KEY?.trim() ?? "",
    bucketName: env.R2_BUCKET_NAME?.trim() ?? "",
  };
}

function safeSegment(value: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(value);
}

/** The key is always built on the server: business, the record, then a random id. */
export function buildTenantFileKey(tenantId: string, scopeId: string, fileId: string): string {
  if (!safeSegment(tenantId) || !safeSegment(scopeId) || !safeSegment(fileId)) {
    throw new Error("Invalid file key parts");
  }
  return `${tenantId}/${scopeId}/${fileId}`;
}

export function isTenantFileKey(tenantId: string, key: string): boolean {
  if (!safeSegment(tenantId) || typeof key !== "string" || key.length === 0 || key.length > 1024) {
    return false;
  }
  if (key.startsWith("/") || key.includes("\\") || /[\x00-\x1f\x7f]/.test(key)) return false;
  const prefix = `${tenantId}/`;
  if (!key.startsWith(prefix)) return false;
  const rest = key.slice(prefix.length);
  if (!rest) return false;
  return rest.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

function clientFor(config: StorageConfig): AwsClient {
  return new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
    retries: 0,
  });
}

function objectUrl(config: StorageConfig, key: string): URL {
  const path = [config.bucketName, ...key.split("/")].map(encodeURIComponent).join("/");
  return new URL(`${config.endpoint}/${path}`);
}

export async function putTenantFileObject(
  input: {
    tenantId: string;
    /** The invoice, contact or company the file belongs to. */
    scopeId: string;
    fileId: string;
    contentType: string;
    body: Uint8Array;
  },
  options: FileStorageOptions = {},
): Promise<FileStorageResult<{ key: string }>> {
  let key: string;
  try {
    key = buildTenantFileKey(input.tenantId, input.scopeId, input.fileId);
  } catch {
    return { ok: false, reason: "invalid_key" };
  }
  if (!isTenantFileKey(input.tenantId, key)) return { ok: false, reason: "invalid_key" };

  const config = configFromEnv(options.env ?? process.env);
  if (!config) return { ok: false, reason: "not_configured" };

  try {
    const aws = clientFor(config);
    const signed = await aws.sign(objectUrl(config, key), {
      method: "PUT",
      headers: { "Content-Type": input.contentType },
      body: input.body as unknown as BodyInit,
    });
    const response = await (options.fetcher ?? globalThis.fetch)(signed);
    if (!response.ok) return { ok: false, reason: "request_failed", status: response.status };
    return { ok: true, data: { key } };
  } catch {
    return { ok: false, reason: "request_failed" };
  }
}

export async function deleteTenantFileObject(
  tenantId: string,
  key: string,
  options: FileStorageOptions = {},
): Promise<FileStorageResult<{ key: string }>> {
  // Check the business prefix before env or any network call, so a bad row can
  // never ask R2 to touch another business's object.
  if (!isTenantFileKey(tenantId, key)) return { ok: false, reason: "invalid_key" };

  const config = configFromEnv(options.env ?? process.env);
  if (!config) return { ok: false, reason: "not_configured" };

  try {
    const aws = clientFor(config);
    const signed = await aws.sign(objectUrl(config, key), { method: "DELETE" });
    const response = await (options.fetcher ?? globalThis.fetch)(signed);
    if (!response.ok) return { ok: false, reason: "request_failed", status: response.status };
    return { ok: true, data: { key } };
  } catch {
    return { ok: false, reason: "request_failed" };
  }
}

/** True only when the object is still in the bucket. A missing object reads as false. */
export async function tenantFileExists(
  tenantId: string,
  key: string,
  options: FileStorageOptions = {},
): Promise<FileStorageResult<{ exists: boolean }>> {
  if (!isTenantFileKey(tenantId, key)) return { ok: false, reason: "invalid_key" };

  const config = configFromEnv(options.env ?? process.env);
  if (!config) return { ok: false, reason: "not_configured" };

  try {
    const aws = clientFor(config);
    const signed = await aws.sign(objectUrl(config, key), { method: "HEAD" });
    const response = await (options.fetcher ?? globalThis.fetch)(signed);
    if (response.status === 404) return { ok: true, data: { exists: false } };
    if (!response.ok) return { ok: false, reason: "request_failed", status: response.status };
    return { ok: true, data: { exists: true } };
  } catch {
    return { ok: false, reason: "request_failed" };
  }
}

export async function createSignedTenantFileUrl(
  tenantId: string,
  key: string,
  options: FileStorageOptions = {},
): Promise<FileStorageResult<{ url: string; expiresInSeconds: number }>> {
  if (!isTenantFileKey(tenantId, key)) return { ok: false, reason: "invalid_key" };

  const config = configFromEnv(options.env ?? process.env);
  if (!config) return { ok: false, reason: "not_configured" };

  try {
    const aws = clientFor(config);
    const url = objectUrl(config, key);
    url.searchParams.set("X-Amz-Expires", String(FILE_SIGNED_URL_TTL_SECONDS));
    const signed = await aws.sign(url, { method: "GET", aws: { signQuery: true } });
    return {
      ok: true,
      data: { url: signed.url.toString(), expiresInSeconds: FILE_SIGNED_URL_TTL_SECONDS },
    };
  } catch {
    return { ok: false, reason: "request_failed" };
  }
}
