/** Shared with the deleted records page and its restore buttons. */

export const DELETED_RECORD_TYPES = [
  "contact",
  "note",
  "appointment",
  "form",
  "form_submission",
] as const;

export type DeletedRecordType = (typeof DELETED_RECORD_TYPES)[number];

export const DELETED_RECORD_LABEL: Record<DeletedRecordType, string> = {
  contact: "Contact",
  note: "Note",
  appointment: "Appointment",
  form: "Form",
  form_submission: "Form submission",
};

export type DeletedRecord = {
  recordType: DeletedRecordType;
  recordId: string;
  name: string;
  deletedAt: string;
  deletedBy: string | null;
};
