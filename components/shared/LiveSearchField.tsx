"use client";

import { useDeferredValue, useEffect, useRef, useState } from "react";
import { SearchField } from "./SearchField";
import { useFilterUrl } from "./useFilterUrl";

/**
 * Search filters as the reader types. `useDeferredValue` lets the field keep up
 * while the navigation trails the typing, and the last pushed value keeps the
 * deferred update from writing the same URL twice.
 */
export function LiveSearchField({
  param,
  initial,
  label,
  placeholder,
  className,
  showLabel,
}: {
  param: string;
  initial: string;
  label: string;
  placeholder: string;
  className?: string;
  showLabel?: boolean;
}) {
  const [value, setValue] = useState(initial);
  const deferred = useDeferredValue(value);
  const push = useFilterUrl();
  const lastPushed = useRef(initial);

  useEffect(() => {
    if (deferred !== value) return;
    if (deferred === lastPushed.current) return;
    lastPushed.current = deferred;
    push({ [param]: deferred || null }, { resetPage: true });
  }, [deferred, value, param, push]);

  useEffect(() => {
    // The URL echo of this field's own push must not overwrite text typed while
    // the server caught up; any other change is external, such as Clear.
    if (initial === lastPushed.current) return;
    lastPushed.current = initial;
    setValue(initial);
  }, [initial]);

  return (
    <SearchField
      label={label}
      showLabel={showLabel}
      value={value}
      onChange={setValue}
      placeholder={placeholder}
      className={className}
    />
  );
}
