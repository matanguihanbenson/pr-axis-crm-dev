import { Mail, Phone } from "lucide-react";

export function ContactMethods({ phone, email }: { phone: string | null; email: string | null }) {
  if (!phone && !email) return <p className="text-xs text-muted">No phone or email</p>;
  return (
    <address className="flex min-w-0 flex-col items-start gap-1 text-left text-xs not-italic wrap-anywhere">
      {phone && (
        <a href={`tel:${phone}`} className="inline-flex items-center gap-2 tabular-nums text-ink hover:text-accent hover:underline">
          <Phone className="size-3.5 shrink-0 text-muted" aria-hidden />{phone}
        </a>
      )}
      {email && (
        <a href={`mailto:${email}`} className="inline-flex max-w-full items-center gap-2 text-muted hover:text-accent hover:underline">
          <Mail className="size-3.5 shrink-0" aria-hidden />{email}
        </a>
      )}
    </address>
  );
}
