import { TIME_COPY } from "@/lib/time-entries";

export const CONTACT_TIME_PAGE_SIZE = 20;
export const CONTACT_TIME_MAX_PAGE = 100;

export const CONTACT_TIME_COPY = {
  title: TIME_COPY.title,
  description: "Logged hours on projects linked to this person, newest first.",
  totalHours: TIME_COPY.totalLogged,
  thisWeek: TIME_COPY.thisWeek,
  empty: "No time on this account yet.",
  noTask: TIME_COPY.noTask,
  showMore: TIME_COPY.showMore,
  formerMember: TIME_COPY.formerMember,
} as const;

export type ContactTimeEntry = {
  id: string;
  minutes: number;
  spentOn: string;
  projectId: string;
  projectName: string;
  projectHref: string;
  taskId: string | null;
  taskTitle: string | null;
  personLabel: string;
};

export type ContactTimeData = {
  totalMinutes: number;
  weekMinutes: number;
  hasMore: boolean;
  page: number;
  entries: ContactTimeEntry[];
};

export function contactTimePage(raw: string | undefined): number {
  const value = typeof raw === "string" ? Number.parseInt(raw, 10) : Number.NaN;
  if (!Number.isFinite(value) || value < 1) return 1;
  return Math.min(CONTACT_TIME_MAX_PAGE, Math.trunc(value));
}

export function contactTimeLimit(page: number | undefined): number {
  const safe = Number.isFinite(page)
    ? Math.min(CONTACT_TIME_MAX_PAGE, Math.max(1, Math.trunc(page as number)))
    : 1;
  return safe * CONTACT_TIME_PAGE_SIZE;
}

export function contactTimeHref(contactId: string, page: number): string {
  const safe = Math.min(CONTACT_TIME_MAX_PAGE, Math.max(2, Math.trunc(page)));
  return `/contacts/${contactId}?timePage=${safe}#contact-time`;
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function whole(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function optionalText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text || null;
}

type RawContactTimeEntry = {
  id?: unknown;
  minutes?: unknown;
  spent_on?: unknown;
  project_id?: unknown;
  project_name?: unknown;
  task_id?: unknown;
  task_title?: unknown;
  creator_label?: unknown;
};

type RawContactTime = {
  total_minutes?: unknown;
  week_minutes?: unknown;
  has_more?: unknown;
  entries?: unknown;
};

export function mapContactTime(raw: unknown, page: number): ContactTimeData {
  const data = record(raw) as RawContactTime | null;
  const entries = Array.isArray(data?.entries)
    ? data.entries.flatMap((item): ContactTimeEntry[] => {
        const row = record(item) as RawContactTimeEntry | null;
        if (!row) return [];
        const id = optionalText(row.id);
        const minutes = whole(row.minutes);
        const spentOn = optionalText(row.spent_on);
        const projectId = optionalText(row.project_id);
        const projectName = optionalText(row.project_name);
        if (!id || minutes === 0 || !spentOn || !projectId || !projectName) return [];
        return [
          {
            id,
            minutes,
            spentOn,
            projectId,
            projectName,
            projectHref: `/projects/${projectId}`,
            taskId: optionalText(row.task_id),
            taskTitle: optionalText(row.task_title),
            personLabel: optionalText(row.creator_label) ?? CONTACT_TIME_COPY.formerMember,
          },
        ];
      })
    : [];
  return {
    totalMinutes: whole(data?.total_minutes),
    weekMinutes: whole(data?.week_minutes),
    hasMore: data?.has_more === true,
    page,
    entries,
  };
}
