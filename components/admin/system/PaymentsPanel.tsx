import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_LINES,
  PAYMENT_METHOD_ORDER,
  paymentMethodView,
  readPaymentMethodSwitches,
} from "@/lib/payments/methods";
import { ModulePurchasesList } from "./ModulePurchasesList";
import { PaymentGraceList } from "./PaymentGraceList";
import { PaymentMethodSwitch } from "./PaymentMethodSwitch";

/** The platform switches that decide which payment provider a client can use. */
export async function PaymentsPanel() {
  const switches = await readPaymentMethodSwitches();

  return (
    <div>
      <div className="mb-4">
        <h2 className="text-lg font-medium text-ink">Payment methods</h2>
        <p className="mt-1 max-w-prose text-xs text-muted">
          Turn a method on or off for every client. The pay screen reads this at
          runtime, and the server refuses a checkout for a method that is off.
        </p>
      </div>

      <Card>
        <CardHeader
          title="Checkout providers"
          description="Polar starts on. PayMongo starts off until live keys exist."
        />
        <CardBody className="space-y-0 border-t border-hairline p-0">
          {PAYMENT_METHOD_ORDER.map((id) => {
            const view = paymentMethodView(id, switches[id]);
            return (
              <div
                key={id}
                className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline px-4 py-3 last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{PAYMENT_METHOD_LABELS[id]}</p>
                  <p className="mt-0.5 max-w-prose text-xs text-muted">
                    {PAYMENT_METHOD_LINES[id]}
                  </p>
                </div>
                <PaymentMethodSwitch id={id} label={view.label} enabled={view.enabled} />
              </div>
            );
          })}
        </CardBody>
      </Card>

      <PaymentGraceList />
      <ModulePurchasesList />
    </div>
  );
}
