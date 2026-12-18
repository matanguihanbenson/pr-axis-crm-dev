import { Building2 } from "lucide-react";

export function CompanyListMark({ logoUrl }: { logoUrl: string | null }) {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt=""
        className="size-8 shrink-0 rounded-control border border-hairline bg-surface object-contain"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-control border border-hairline bg-raised text-muted"
    >
      <Building2 className="size-4" />
    </span>
  );
}
