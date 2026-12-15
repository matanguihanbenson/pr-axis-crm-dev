"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";

type Selection = {
  selected: ReadonlySet<string>;
  allSelected: boolean;
  someSelected: boolean;
  itemName: string;
  toggle: (id: string) => void;
  toggleAll: () => void;
  clear: () => void;
};

const SelectionContext = createContext<Selection | null>(null);

/**
 * Selection state for one page of table rows. It lives in the browser so the
 * server table can keep receiving render functions, and it drops ids that are
 * no longer on the page, so a bulk action can only ever touch visible rows.
 */
export function SelectionProvider({
  ids,
  itemName = "rows",
  children,
}: {
  ids: string[];
  itemName?: string;
  children: ReactNode;
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const key = ids.join("|");

  useEffect(() => {
    setSelected((current) => {
      const allowed = new Set(ids);
      const next = new Set([...current].filter((id) => allowed.has(id)));
      return next.size === current.size ? current : next;
    });
    // ids is captured through key: a new array with the same ids is not a change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const value = useMemo<Selection>(() => {
    const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
    return {
      selected,
      allSelected,
      someSelected: selected.size > 0 && !allSelected,
      itemName,
      toggle(id) {
        setSelected((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      },
      toggleAll() {
        setSelected((current) => {
          const allowed = new Set(ids);
          const every = ids.length > 0 && ids.every((id) => current.has(id));
          return every ? new Set() : new Set([...current, ...allowed]);
        });
      },
      clear() {
        setSelected(new Set());
      },
    };
  }, [ids, itemName, selected]);

  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useSelection(): Selection {
  const value = useContext(SelectionContext);
  if (!value) throw new Error("SelectionProvider is missing above this table.");
  return value;
}

export function SelectRowCheckbox({ id, label }: { id: string; label: string }) {
  const { selected, toggle } = useSelection();
  return (
    <span className="touch-target inline-flex items-center justify-center">
      <CheckboxInput
        label={`Select ${label}`}
        isLabelHidden
        size="sm"
        value={selected.has(id)}
        onChange={() => toggle(id)}
      />
    </span>
  );
}

export function SelectAllCheckbox() {
  const { allSelected, someSelected, itemName, toggleAll } = useSelection();
  return (
    <span className="touch-target inline-flex items-center justify-center">
      <CheckboxInput
        label={`Select all ${itemName} on this page`}
        isLabelHidden
        size="sm"
        value={allSelected ? true : someSelected ? "indeterminate" : false}
        onChange={toggleAll}
      />
    </span>
  );
}
