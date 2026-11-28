import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { AppError } from "@/lib/errors";

const ALGORITHM = "aes-256-gcm";

function key(): Buffer {
  const raw = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!raw) {
    throw new AppError("CRM_CONFIG_MISSING", {
      detail: {
        missing: ["CREDENTIALS_ENCRYPTION_KEY"],
        fix: "Generate a 32-byte key, store it base64, and add it to the server environment.",
      },
    });
  }
  const decoded = Buffer.from(raw, "base64");
  if (decoded.length !== 32) {
    throw new AppError("CRM_CONFIG_MISSING", {
      detail: { reason: "CREDENTIALS_ENCRYPTION_KEY must decode to exactly 32 bytes." },
    });
  }
  return decoded;
}

/** Store as base64(iv).base64(tag).base64(ciphertext). */
export function encryptCredential(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((part) => part.toString("base64")).join(".");
}

export function decryptCredential(payload: string): string {
  const [ivPart, tagPart, dataPart] = payload.split(".");
  if (!ivPart || !tagPart || !dataPart) {
    throw new AppError("CRM_CONFIG_MISSING", {
      detail: { reason: "Stored credential is not in the expected encrypted format." },
    });
  }
  try {
    const decipher = createDecipheriv(ALGORITHM, key(), Buffer.from(ivPart, "base64"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataPart, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw new AppError("CRM_CONFIG_MISSING", {
      detail: {
        reason: "The stored credential could not be decrypted. The encryption key may have changed.",
      },
    });
  }
}
