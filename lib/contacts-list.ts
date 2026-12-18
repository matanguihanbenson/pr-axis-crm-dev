import type { Contact } from "./db/types";

export const CONTACTS_PAGE_SIZE = 50;

export type ContactsListQuery = {
  q: string;
  company: string;
  tag: string;
  showDeleted: boolean;
  showArchived: boolean;
  page: number;
};

export type ContactsListData = {
  rows: Contact[];
  total: number;
  allTotal: number;
};
