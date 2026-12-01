"use client";

import { Search } from "lucide-react";
import { Input } from "@/components/ui/Input";

export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <Input
      label={label}
      isLabelHidden
      startIcon={<Search className="size-4" aria-hidden />}
      hasClear
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className={className}
    />
  );
}
