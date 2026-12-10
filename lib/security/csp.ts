export type ContentSecurityPolicyInput = {
  /** A fresh value per request; Next.js stamps its own inline scripts with it. */
  nonce: string;
  isDevelopment: boolean;
  supabaseOrigin: string;
};

/**
 * Scripts run only from our origin, a nonce, or Cloudflare Turnstile; no inline
 * script runs without the nonce. Styles keep 'unsafe-inline' because the design
 * system emits style attributes, and that exception is recorded in the build
 * report. React's dev build needs eval to rebuild a call stack, so it is dev
 * only.
 */
export function buildContentSecurityPolicy({
  nonce,
  isDevelopment,
  supabaseOrigin,
}: ContentSecurityPolicyInput): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com${
      isDevelopment ? " 'unsafe-eval'" : ""
    }`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseOrigin} https://*.supabase.co https://challenges.cloudflare.com`,
    "frame-src https://challenges.cloudflare.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}
