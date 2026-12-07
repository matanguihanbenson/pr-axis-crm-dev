"use client";

import { useState } from "react";
import { Checkbox, Input } from "@/components/ui/Input";
import {
  MEETING_DETAILS_MAX,
  MEETING_LABEL_MAX,
  MEETING_METHODS,
  meetingEnabledName,
  meetingFieldName,
  type MeetingMethod,
  type MeetingMethodId,
} from "@/lib/booking";

const DETAILS: Partial<Record<MeetingMethodId, { label: string; hint: string }>> = {
  in_person: { label: "Address", hint: "Where customers should come." },
  google_meet: { label: "Meet link", hint: "The link customers join at." },
  zoom: { label: "Zoom link", hint: "The link customers join at." },
  custom: { label: "Details", hint: "A link or a short note to show after booking." },
};

/**
 * One card per way to meet: the switch, then the field that method needs. A
 * field stays hidden until its switch is on, so an unset method adds no noise.
 */
export function MeetingMethodsFields({
  values,
  businessAddress,
  errors,
  disabled,
}: {
  values: MeetingMethod[];
  businessAddress: string | null;
  errors: Record<string, string>;
  disabled?: boolean;
}) {
  const stored = new Map(values.map((method) => [method.id, method]));
  const [on, setOn] = useState<Partial<Record<MeetingMethodId, boolean>>>(() =>
    Object.fromEntries(MEETING_METHODS.map((method) => [method.id, stored.has(method.id)])),
  );

  return (
    <fieldset disabled={disabled} className="space-y-3">
      {MEETING_METHODS.map((method) => {
        const detail = DETAILS[method.id];
        const saved = stored.get(method.id);
        return (
          <div key={method.id} className="rounded-control border border-hairline px-3 py-2.5">
            <Checkbox
              label={method.label}
              name={meetingEnabledName(method.id)}
              defaultChecked={saved !== undefined}
              onChange={(checked) =>
                setOn((current) => ({ ...current, [method.id]: checked }))
              }
            />
            {detail && on[method.id] ? (
              <div className="mt-3 space-y-3">
                {method.id === "custom" ? (
                  <Input
                    label="Name"
                    hint="What customers see, such as WhatsApp."
                    name="meeting_custom_label"
                    defaultValue={saved?.label ?? ""}
                    maxLength={MEETING_LABEL_MAX}
                    error={errors.meeting_custom_label}
                  />
                ) : null}
                <Input
                  label={detail.label}
                  hint={detail.hint}
                  name={meetingFieldName(method.id)}
                  defaultValue={
                    saved?.details ??
                    (method.id === "in_person" ? (businessAddress ?? "") : "")
                  }
                  maxLength={MEETING_DETAILS_MAX}
                  error={errors[meetingFieldName(method.id)]}
                />
              </div>
            ) : null}
          </div>
        );
      })}
    </fieldset>
  );
}
