export type PersonFieldErrors = Partial<Record<"name" | "phone" | "email", string>>;

/**
 * The Add person checks. One way to reach the person is enough, so a phone
 * alone or an email alone passes; both empty does not.
 */
export function personFieldErrors(fields: {
  name: string;
  phone: string;
  email: string;
}): PersonFieldErrors {
  const errors: PersonFieldErrors = {};
  if (!fields.name.trim()) errors.name = "Add a name for this person.";
  const phone = fields.phone.trim();
  const email = fields.email.trim();
  if (!phone && !email) {
    errors.phone = "Add a phone number or an email for this person.";
  } else {
    const digits = phone.replace(/\D/g, "");
    if (phone && (/[A-Za-z]/.test(phone) || digits.length < 7)) {
      errors.phone = "Use digits only, with at least 7 digits.";
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = "Add a full email address, like name@example.com.";
    }
  }
  return errors;
}
