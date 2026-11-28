"use client";

import { useState, type ChangeEvent } from "react";
import { Selector } from "@astryxdesign/core/Selector";
import type { SelectorOptionData } from "@astryxdesign/core/Selector";
import { TextArea } from "@astryxdesign/core/TextArea";
import type { TextAreaProps } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import type { TextInputProps } from "@astryxdesign/core/TextInput";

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
  placeholder,
  size,
  disabled,
  required,
  onChange,
}: FieldShell & {
  id?: string;
  name?: string;
  options: SelectorOptionData[];
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  required?: boolean;
  onChange?: (value: string) => void;
}) {
  const [chosen, setChosen] = useState(defaultValue);

  return (
    <Selector
      id={id}
      label={label}
      isLabelHidden={isLabelHidden}
      options={options}
      value={value ?? chosen}
      placeholder={placeholder}
      size={size}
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
