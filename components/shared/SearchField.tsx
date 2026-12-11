"use client";

import { Search } from "lucide-react";
import { Input } from "@/components/ui/Input";

export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  className,
  size,
  showLabel = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
}) {
  return (
    <Input
      label={label}
      isLabelHidden={!showLabel}
      startIcon={<Search className="size-4" aria-hidden />}
      hasClear
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className={className}
      size={size}
    />
  );
}
