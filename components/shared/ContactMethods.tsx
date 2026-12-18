import { Mail, Phone } from "lucide-react";

export function ContactMethods({
  phone,
  email,
  touchTargets = false,
}: {
  phone: string | null;
  email: string | null;
  touchTargets?: boolean;
}) {
  if (!phone && !email) return <p className="text-xs text-muted">No phone or email</p>;
  const linkClass = touchTargets ? "min-h-11" : "";
  return (
    <address className="flex min-w-0 flex-col items-start gap-1 text-left text-xs not-italic wrap-anywhere">
      {phone && (
        <a href={`tel:${phone}`} className={`inline-flex items-center gap-2 tabular-nums text-ink hover:text-accent hover:underline ${linkClass}`}>
          <Phone className="size-3.5 shrink-0 text-muted" aria-hidden />{phone}
        </a>
      )}
      {email && (
        <a href={`mailto:${email}`} className={`inline-flex max-w-full items-center gap-2 text-muted hover:text-accent hover:underline ${linkClass}`}>
          <Mail className="size-3.5 shrink-0" aria-hidden />{email}
        </a>
      )}
    </address>
  );
}
