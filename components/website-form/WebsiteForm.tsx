"use client";

import { useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";
import { submitWebsiteFormAction } from "@/app/f/[token]/actions";
import { TurnstileWidget } from "@/components/shared/TurnstileWidget";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { WEBSITE_FORM, WEBSITE_FORM_LIMITS } from "@/lib/website-form";

/**
 * The three fields and one button a visitor sees. The phone and the message are
 * optional; the honeypot is hidden from a person and refused when filled.
 */
export function WebsiteForm({
  token,
  siteKey,
  via,
}: {
  token: string;
  siteKey: string | null;
  /** "page" is the public bio page, which has the one-a-minute rule. */
  via?: "page";
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [company, setCompany] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();

  if (sent) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-ink">
        <CheckCircle2 className="size-4 text-accent" aria-hidden />
        {WEBSITE_FORM.sent}
      </p>
    );
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await submitWebsiteFormAction({
            token,
            name,
            email,
            phone,
            message,
            company,
            turnstileToken,
            ...(via ? { via } : {}),
          });
          if (result.error) {
            setError(result.error);
            return;
          }
          setSent(true);
        });
      }}
    >
      <Input
        label={WEBSITE_FORM.name}
        name="name"
        value={name}
        required
        maxLength={WEBSITE_FORM_LIMITS.name}
        onChange={(event) => setName(event.target.value)}
      />
      <Input
        label={WEBSITE_FORM.email}
        name="email"
        type="email"
        value={email}
        required
        maxLength={WEBSITE_FORM_LIMITS.email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <Input
        label={WEBSITE_FORM.phone}
        name="phone"
        type="tel"
        value={phone}
        maxLength={WEBSITE_FORM_LIMITS.phone}
        onChange={(event) => setPhone(event.target.value)}
      />
      <Textarea
        label={WEBSITE_FORM.message}
        name="message"
        value={message}
        maxLength={WEBSITE_FORM_LIMITS.message}
        onChange={(event) => setMessage(event.target.value)}
      />
      <div aria-hidden className="hidden">
        <label htmlFor="website-form-company">Company</label>
        <input
          id="website-form-company"
          name="company"
          tabIndex={-1}
          autoComplete="off"
          value={company}
          onChange={(event) => setCompany(event.target.value)}
        />
      </div>

      {siteKey ? <TurnstileWidget siteKey={siteKey} onToken={setTurnstileToken} /> : null}

      {error ? (
        <p role="alert" className="text-sm text-muted">
          {error}
        </p>
      ) : null}

      <Button type="submit" variant="primary" className="min-h-11 w-full" disabled={pending}>
        {pending ? WEBSITE_FORM.sending : WEBSITE_FORM.send}
      </Button>
    </form>
  );
}
