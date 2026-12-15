import type { PaymentGraceBannerModel } from "@/lib/payments/grace";

/** Plain owner banner shown while a failed payment is inside its grace days. */
export function PaymentGraceBanner({ banner }: { banner: PaymentGraceBannerModel | null }) {
  if (!banner) return null;
  return (
    <div
      role="status"
      className="rounded-control border border-warning/40 bg-warning/10 p-3 text-sm text-ink"
    >
      <p className="font-medium">{banner.line}</p>
      <p className="mt-1 text-xs text-muted">{banner.daysLeftLine}</p>
    </div>
  );
}
