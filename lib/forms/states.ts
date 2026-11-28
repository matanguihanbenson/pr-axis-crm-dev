import type { ErrorCode } from "@/lib/errors";

export type ContactFormState = {
  error: string | null;
  fields: Record<string, string>;
};

export const EMPTY_CONTACT_STATE: ContactFormState = { error: null, fields: {} };

export type SettingsState = {
  error: string | null;
  notice: string | null;
  fields: Record<string, string>;
};

export const EMPTY_SETTINGS_STATE: SettingsState = {
  error: null,
  notice: null,
  fields: {},
};

export type AccountState = {
  error: string | null;
  notice: string | null;
  fields: Record<string, string>;
};

export const EMPTY_ACCOUNT_STATE: AccountState = {
  error: null,
  notice: null,
  fields: {},
};

export type CreateClientState =
  | {
      status: "error";
      error: string;
      errorCode: ErrorCode;
      errorDetail: Record<string, unknown>;
      fields: Record<string, string>;
    }
  | {
      status: "created";
      tenantId: string;
      tenantName: string;
      onboardingLink: string;
      accessCode: string;
      codeExpiresAt: string;
      reviewLink: string;
    };

export type OnboardingSendState = {
  error: string | null;
  notice: string | null;
};

export type NoteState = {
  error: string | null;
  notice: string | null;
};

export const EMPTY_NOTE_STATE: NoteState = { error: null, notice: null };

