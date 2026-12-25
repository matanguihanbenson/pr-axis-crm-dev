/**
 * The rows the mail gate reads from `system_settings`, with the range each one
 * allows. `reserve_mail_send` refuses every send when one of these keys is
 * missing or not a plain number, so the admin screen must never show a blank
 * or a zero in place of a missing row.
 */
export type MailLimitRow = {
  key: string;
  label: string;
  controls: string;
  min: number;
  max: number;
};

export const MAIL_LIMIT_ROWS: readonly MailLimitRow[] = [
  {
    key: "mail_plan_day_starter",
    label: "Starter daily limit",
    controls: "The most emails one Starter business can send in a day.",
    min: 1,
    max: 100000,
  },
  {
    key: "mail_plan_day_crm_system",
    label: "Growth daily limit",
    controls: "The most emails one Growth business can send in a day.",
    min: 1,
    max: 100000,
  },
  {
    key: "mail_plan_day_full_automate",
    label: "Agency daily limit",
    controls: "The most emails one Agency business can send in a day.",
    min: 1,
    max: 100000,
  },
  {
    key: "mail_minute_limit",
    label: "Business minute limit",
    controls: "The most emails one business can send in a minute.",
    min: 1,
    max: 1000,
  },
  {
    key: "mail_tenant_day_limit",
    label: "Business daily limit",
    controls: "The most emails one business can send in a day, whatever its plan.",
    min: 1,
    max: 100000,
  },
  {
    key: "mail_global_day_limit",
    label: "All businesses daily limit",
    controls: "The most emails every business together can send in a day.",
    min: 1,
    max: 1000000,
  },
  {
    key: "mail_cost_micros",
    label: "Cost of one email",
    controls: "The cost counted for one email, in millionths of a dollar. The spend figures use it.",
    min: 0,
    max: 1000000,
  },
  {
    key: "mail_warn_percent",
    label: "Spend warning share",
    controls: "The share of a plan's daily limit that writes one warning, as a percent.",
    min: 1,
    max: 100,
  },
];

export function mailLimitRow(key: string): MailLimitRow | null {
  return MAIL_LIMIT_ROWS.find((row) => row.key === key) ?? null;
}

export type MailLimitCheck =
  | { ok: true; value: number }
  | { ok: false; error: string };

/**
 * The gate reads a key with `^[0-9]{1,9}$`, so only plain digits can be saved.
 * A zero is a real value for the cost and a stop for every other row, so the
 * range refuses it there instead of letting one save stop all sending.
 */
export function parseMailLimitValue(row: MailLimitRow, raw: string): MailLimitCheck {
  const text = raw.trim();
  if (text === "") {
    return { ok: false, error: "Enter a number. An empty value stops all sending." };
  }
  if (!/^[0-9]{1,9}$/.test(text)) {
    return {
      ok: false,
      error: "Use a whole number only, with no sign, space or decimal point.",
    };
  }
  const value = Number(text);
  if (value < row.min || value > row.max) {
    return { ok: false, error: `Use a whole number from ${row.min} to ${row.max}.` };
  }
  return { ok: true, value };
}
