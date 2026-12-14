import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { FIELDS_EMPTY, valueWords, type FieldWithValue } from "@/lib/fields-words";

/** The owner's own facts on a person, in the owner's order, after the blocks. */
export function ContactFields({
  fields,
  currency,
}: {
  fields: FieldWithValue[];
  currency: string | null;
}) {
  if (fields.length === 0) return null;

  return (
    <Card className="mt-4">
      <CardHeader title="Your fields" />
      <CardBody className="border-t border-hairline">
        <dl className="divide-y divide-hairline">
          {fields.map((field) => (
            <div key={field.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5">
              <dt className="text-sm text-muted">{field.label}</dt>
              <dd className={`text-sm ${field.value ? "text-ink" : "text-muted"}`}>
                {field.value ? valueWords(field, field.value, currency) : FIELDS_EMPTY.emptyValue}
              </dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}
