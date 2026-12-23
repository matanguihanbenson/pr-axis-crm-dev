import type { Contact } from "./db/types";

export const CONTACTS_PAGE_SIZE = 50;

export type ContactsListQuery = {
  q: string;
  company: string;
  tag: string;
  showDeleted: boolean;
  page: number;
};

export type ArchivedContactsQuery = {
  q: string;
  page: number;
};

export type ContactsListData = {
  rows: Contact[];
  total: number;
  allTotal: number;
};

/** Old bookmarked archived links now open the Archived contacts page. */
export function contactsArchivedRedirect(params: { archived?: string }): string | null {
  return params.archived === "on" ? "/contacts/archived" : null;
}
