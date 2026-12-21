"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { InvoiceReminderLogRow } from "@/lib/db/customer-invoice-reminders";

type InvoiceReminderContextValue = {
  reminders: InvoiceReminderLogRow[];
  addReminder: (row: InvoiceReminderLogRow) => void;
};

const InvoiceReminderContext = createContext<InvoiceReminderContextValue | null>(null);

/** Keeps the reminder button and the reminder card in step without a reload. */
export function InvoiceReminderProvider({
  initialReminders,
  children,
}: {
  initialReminders: InvoiceReminderLogRow[];
  children: ReactNode;
}) {
  const [reminders, setReminders] = useState<InvoiceReminderLogRow[]>(initialReminders);
  const addReminder = useCallback((row: InvoiceReminderLogRow) => {
    setReminders((current) => [
      row,
      ...current.filter((item) => item.id !== row.id),
    ]);
  }, []);
  const value = useMemo(
    () => ({ reminders, addReminder }),
    [reminders, addReminder],
  );
  return (
    <InvoiceReminderContext.Provider value={value}>
      {children}
    </InvoiceReminderContext.Provider>
  );
}

export function useInvoiceReminderContext(): InvoiceReminderContextValue | null {
  return useContext(InvoiceReminderContext);
}
