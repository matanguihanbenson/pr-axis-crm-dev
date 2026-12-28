"use client";

import { useState } from "react";
import { Selector } from "@astryxdesign/core/Selector";
import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";
import { Input } from "./Input";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryOptions = getCountries().map(country => ({
  value: country,
  label: `${regionNames.of(country) ?? country} +${getCountryCallingCode(country)}`,
  icon: <span aria-hidden className={`fi fi-${country.toLowerCase()}`} />,
})).sort((a, b) => a.label.localeCompare(b.label));

function split(value: string, preferred: CountryCode) {
  const parsed = value.trim().startsWith("+") ? parsePhoneNumberFromString(value) : undefined;
  if (parsed) {
    const sameCode = getCountryCallingCode(preferred) === parsed.countryCallingCode;
    const country = parsed.country ?? (sameCode ? preferred : countryOptions.find(
      option => getCountryCallingCode(option.value) === parsed.countryCallingCode,
    )?.value);
    if (country) return { country, national: String(parsed.nationalNumber) };
  }
  return { country: preferred, national: value };
}

export function PhoneInput({
  label, id, name, value, defaultValue = "", onChange, required, hint, error,
  placeholder, isDisabled, className, maxLength, size, defaultCountry = "PH",
}: {
  label: string;
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  hint?: string;
  error?: string;
  placeholder?: string;
  isDisabled?: boolean;
  className?: string;
  maxLength?: number;
  size?: "sm" | "md" | "lg";
  defaultCountry?: CountryCode;
}) {
  const [draft, setDraft] = useState(() => ({ ...split(value ?? defaultValue, defaultCountry), full: value ?? defaultValue }));
  const current = value === undefined || value === draft.full
    ? draft
    : { ...split(value, defaultCountry), full: value };

  function change(country: CountryCode, national: string) {
    if (national.trim().startsWith("+")) {
      const pasted = split(national, country);
      if (pasted.national !== national) ({ country, national } = pasted);
      else {
        setDraft({ country, national, full: national });
        onChange?.(national);
        return;
      }
    }
    const digits = national.replace(/\D/g, "");
    const parsed = parsePhoneNumberFromString(digits, country);
    const full = digits ? parsed?.isPossible()
      ? parsed.number
      : `+${getCountryCallingCode(country)}${digits}` : "";
    setDraft({ country, national, full });
    onChange?.(full);
  }

  return (
    <fieldset disabled={isDisabled} className={`min-w-0${className ? ` ${className}` : ""}`}>
      <legend className="mb-1 text-sm font-medium text-ink">{label}</legend>
      <section className="flex min-w-0 gap-2">
        <Selector
          label={`${label} country code`}
          isLabelHidden
          value={current.country}
          options={countryOptions}
          hasSearch
          searchPlaceholder="Search country or code"
          size={size}
          isDisabled={isDisabled}
          containerClassName="w-28 shrink-0"
          renderValue={() => (
            <span className="flex items-center gap-2">
              <span aria-hidden className={`fi fi-${current.country.toLowerCase()}`} />
              +{getCountryCallingCode(current.country)}
            </span>
          )}
          onChange={next => {
            const choice = countryOptions.find(option => option.value === next);
            if (choice) change(choice.value, current.national);
          }}
        />
        <Input
          id={id}
          label={label}
          isLabelHidden
          type="tel"
          autoComplete="tel-national"
          value={current.national}
          onChange={event => change(current.country, event.target.value)}
          placeholder={placeholder?.startsWith("+") ? undefined : placeholder}
          required={required}
          maxLength={maxLength}
          size={size}
          isDisabled={isDisabled}
          error={error}
          className="min-w-0 flex-1"
        />
      </section>
      {name && <input type="hidden" name={name} value={current.full} />}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </fieldset>
  );
}
