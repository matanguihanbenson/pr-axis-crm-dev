import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { FIELDS_EMPTY, valueWords, type FieldWithValue } from "@/lib/fields-words";

export function ContactFields({
  fields,
  currency,
}: {
  fields: FieldWithValue[];
  currency: string | null;
}) {
  if (fields.length === 0) return null;

  return (
    <Card className="min-w-0 lg:col-span-2">
      <CardHeader title="Your fields" />
      <CardBody className="border-t border-hairline">
        <dl className="divide-y divide-hairline">
          {fields.map((field) => (
            <div key={field.id} className="flex min-w-0 flex-wrap justify-between gap-x-4 gap-y-1 py-2.5">
              <dt className="min-w-0 break-words text-sm text-muted">{field.label}</dt>
              <dd className={`min-w-0 break-words text-sm ${field.value ? "text-ink" : "text-muted"}`}>
                {field.value ? valueWords(field, field.value, currency) : FIELDS_EMPTY.emptyValue}
              </dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}
