"use client";

import { useState } from "react";

/**
 * The business logo above a public document. A missing or broken image falls
 * back to nothing, so the business name text is always the safe header.
 */
export function BusinessLogo({
  logoUrl,
  businessName,
}: {
  logoUrl: string | null;
  businessName: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!logoUrl || failed) return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt={`${businessName} logo`}
      className="mb-2 h-12 max-w-40 rounded-control object-contain object-left"
      onError={() => setFailed(true)}
    />
  );
}
