/** Copy and pure checks for the pictures placed in email templates. */

export const EMAIL_IMAGE_BUCKET = "email-images";
export const EMAIL_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const EMAIL_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const EMAIL_IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";

export const EMAIL_IMAGE_COPY = {
  chooseImage: "Choose image",
  uploading: "Uploading the image...",
  uploaded: "Image uploaded",
  uploadedDetail: "The image is in this block.",
  uploadFailed: "Image not uploaded",
  failed: "The image did not upload. Try again.",
  notConfigured: "Image storage is not set up yet. Contact pr-axis.",
  staffOnly: "Only the business owner can change email templates. You can read and preview them.",
  choose: "Choose a PNG, JPEG or WebP image.",
  tooBig: "Choose an image of 2 MB or less.",
  badType: "Choose a PNG, JPEG or WebP image.",
  badName: "Use a file name of 255 characters or fewer.",
  missing: "Image missing",
  missingDetail: "The image file is missing or deleted. Press Choose image to add it again.",
  noImage: "No image yet",
  noImageDetail: "Press Choose image to add a picture.",
  altLabel: "Alternative text",
  altHint: "One line that describes the image.",
  altRequired: "Write one line of alt text for the image.",
  altTooLong: "The alt text is too long.",
  altOneLine: "Keep the alt text to one line.",
  widthLabel: "Width",
  linkLabel: "Image link",
  linkHint: "Optional. Where the picture goes when pressed.",
  sizeLabel: "Size",
} as const;

export type EmailImageExtension = "png" | "jpg" | "webp";

const ALLOWED_BY_EXTENSION: Record<
  string,
  { extension: EmailImageExtension; mimeType: string; accepted: readonly string[] }
> = {
  ".png": { extension: "png", mimeType: "image/png", accepted: ["image/png"] },
  ".jpg": { extension: "jpg", mimeType: "image/jpeg", accepted: ["image/jpeg"] },
  ".jpeg": { extension: "jpg", mimeType: "image/jpeg", accepted: ["image/jpeg"] },
  ".webp": { extension: "webp", mimeType: "image/webp", accepted: ["image/webp"] },
};

export type EmailImageFileCheck =
  | { ok: true; extension: EmailImageExtension; mimeType: string }
  | { ok: false; error: string };

/**
 * Both the extension and the browser-supplied type must agree with PNG, JPEG or
 * WebP. The size is checked before any byte is stored.
 */
export function validateEmailImageFile(file: {
  name: string;
  size: number;
  type: string;
}): EmailImageFileCheck {
  const name = file.name.trim();
  if (!name || name.length > 255) return { ok: false, error: EMAIL_IMAGE_COPY.badName };
  if (file.size <= 0) return { ok: false, error: EMAIL_IMAGE_COPY.choose };
  if (file.size > EMAIL_IMAGE_MAX_BYTES) return { ok: false, error: EMAIL_IMAGE_COPY.tooBig };

  const dot = name.lastIndexOf(".");
  const extension = dot >= 0 ? name.slice(dot).toLowerCase() : "";
  const allowed = ALLOWED_BY_EXTENSION[extension];
  if (!allowed) return { ok: false, error: EMAIL_IMAGE_COPY.badType };
  const type = (file.type.split(";")[0] ?? "").trim().toLowerCase();
  if (!allowed.accepted.includes(type)) {
    return { ok: false, error: EMAIL_IMAGE_COPY.badType };
  }
  return { ok: true, extension: allowed.extension, mimeType: allowed.mimeType };
}
