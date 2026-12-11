"use client";

import { useState, type ChangeEvent } from "react";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { InputGroup } from "@astryxdesign/core/InputGroup";
import { Selector } from "@astryxdesign/core/Selector";
import type { SelectorOptionData } from "@astryxdesign/core/Selector";
import { TextArea } from "@astryxdesign/core/TextArea";
import type { TextAreaProps } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import type { TextInputProps } from "@astryxdesign/core/TextInput";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "./Button";

export function fieldStatus(error?: string) {
  return error ? ({ type: "error", message: error } as const) : undefined;
}

type FieldShell = {
  label: string;
  hint?: string;
  error?: string;
  isLabelHidden?: boolean;
  className?: string;
};

type Controlled<E extends Element> = {
  value?: string;
  defaultValue?: string;
  required?: boolean;
  maxLength?: number;
  onChange?: (event: ChangeEvent<E>) => void;
};

// TextInput declares no maxLength prop, and its isRequired adds a visible
// "Required" marker to the label, which is copy the spec does not have. Both
// components forward unknown props to the native control, so the native
// attributes go through this cast and the browser enforces them.
type NativeAttributes = { required?: boolean; maxLength?: number };

function nativeAttributes({
  required,
  maxLength,
}: {
  required?: boolean;
  maxLength?: number;
}): NativeAttributes {
  return {
    ...(required ? { required: true } : {}),
    ...(maxLength === undefined ? {} : { maxLength }),
  } as NativeAttributes;
}

export function Input({
  label,
  hint,
  error,
  isLabelHidden,
  className,
  name,
  value,
  defaultValue = "",
  required,
  maxLength,
  onChange,
  ...props
}: FieldShell &
  Controlled<HTMLInputElement> &
  Omit<
    TextInputProps,
    "label" | "value" | "onChange" | "status" | "description" | "containerClassName" | "htmlName"
  > & { name?: string }) {
  const [typed, setTyped] = useState(defaultValue);

  return (
    <TextInput
      {...props}
      {...nativeAttributes({ required, maxLength })}
      label={label}
      isLabelHidden={isLabelHidden}
      value={value ?? typed}
      htmlName={name}
      description={hint}
      status={fieldStatus(error)}
      containerClassName={className}
      onChange={(next, event) => {
        if (value === undefined) setTyped(next);
        onChange?.(event);
      }}
    />
  );
}

/**
 * A password field with the one show/hide control in the app, so a person can
 * check what they typed before submitting it.
 */
export function PasswordInput({
  label,
  hint,
  error,
  isLabelHidden,
  name,
  value,
  defaultValue = "",
  required,
  maxLength,
  onChange,
  ...props
}: FieldShell &
  Controlled<HTMLInputElement> &
  Omit<
    TextInputProps,
    "label" | "value" | "onChange" | "status" | "description" | "containerClassName" | "htmlName" | "type"
  > & { name?: string }) {
  const [typed, setTyped] = useState(defaultValue);
  const [revealed, setRevealed] = useState(false);

  return (
    <InputGroup
      label={label}
      isLabelHidden={isLabelHidden}
      description={hint}
      status={fieldStatus(error)}
      size={props.size}
      className="relative"
    >
      <TextInput
        {...props}
        {...nativeAttributes({ required, maxLength })}
        label={label}
        isLabelHidden
        type={revealed ? "text" : "password"}
        value={value ?? typed}
        htmlName={name}
        controlClassName="rounded-r-control pr-10"
        onChange={(next, event) => {
          if (value === undefined) setTyped(next);
          onChange?.(event);
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        iconOnly
        aria-label={revealed ? "Hide password" : "Show password"}
        aria-pressed={revealed}
        className="absolute inset-y-0 right-0 z-10"
        icon={revealed ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        onClick={() => setRevealed((current) => !current)}
      />
    </InputGroup>
  );
}

export function Textarea({
  label,
  hint,
  error,
  isLabelHidden,
  className,
  name,
  value,
  defaultValue = "",
  required,
  maxLength,
  onChange,
  ...props
}: FieldShell &
  Controlled<HTMLTextAreaElement> &
  Omit<
    TextAreaProps,
    "label" | "value" | "onChange" | "status" | "description" | "containerClassName" | "htmlName"
  > & { name?: string }) {
  const [typed, setTyped] = useState(defaultValue);

  return (
    <TextArea
      {...props}
      {...nativeAttributes({ required })}
      label={label}
      isLabelHidden={isLabelHidden}
      value={value ?? typed}
      htmlName={name}
      htmlMaxLength={maxLength}
      description={hint}
      status={fieldStatus(error)}
      containerClassName={className}
      onChange={(next, event) => {
        if (value === undefined) setTyped(next);
        onChange?.(event);
      }}
    />
  );
}

export function Checkbox({
  label,
  name,
  defaultChecked = false,
  onChange,
}: {
  label: string;
  name?: string;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  const [checked, setChecked] = useState(defaultChecked);

  return (
    <CheckboxInput
      label={label}
      htmlName={name}
      value={checked}
      onChange={(next) => {
        setChecked(next);
        onChange?.(next);
      }}
    />
  );
}

export function Select({
  label,
  hint,
  error,
  isLabelHidden,
  className,
  id,
  name,
  options,
  value,
  defaultValue = "",
  size,
  variant,
  disabled,
  required,
  onChange,
  hasSearch,
}: FieldShell & {
  id?: string;
  name?: string;
  options: SelectorOptionData[];
  value?: string;
  defaultValue?: string;
  size?: "sm" | "md" | "lg";
  /** `input` is the bordered field; `ghost` is borderless, for a toolbar. */
  variant?: "input" | "secondary" | "ghost";
  disabled?: boolean;
  required?: boolean;
  onChange?: (value: string) => void;
  hasSearch?: boolean;
}) {
  const [chosen, setChosen] = useState(defaultValue);

  return (
    <Selector
      id={id}
      label={label}
      isLabelHidden={isLabelHidden}
      options={options}
      hasSearch={hasSearch}
      value={value ?? chosen}
      size={size}
      variant={variant}
      isDisabled={disabled}
      isRequired={required}
      htmlName={name}
      description={hint}
      status={fieldStatus(error)}
      containerClassName={className}
      onChange={(next) => {
        if (value === undefined) setChosen(next ?? "");
        onChange?.(next ?? "");
      }}
    />
  );
}
