import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaymentReturnModal } from "@/components/client/PaymentReturnModal";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { getClientSession } from "@/lib/auth/session";
import { readPaymentOrder } from "@/lib/db/payments";
import type { PaymentOrder } from "@/lib/payments/types";
import { PAYMENT_COPY } from "@/lib/payments/words";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: PAYMENT_COPY.title };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The return page only reads the order from the database. It never marks an
 * order paid; the signed webhook is the only path that does that. The modal is
 * built from the server-confirmed order, so success never appears early.
 */
export default async function PaymentReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  if (session.data.role !== "client_admin") notFound();

  const params = await searchParams;
  const orderId = typeof params.order === "string" ? params.order.trim() : "";

  let order: PaymentOrder | null = null;
  if (UUID.test(orderId)) {
    const supabase = await getServerSupabase();
    if (!supabase) {
      return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;
    }
    const result = await readPaymentOrder(supabase, session.data.tenant.id, orderId);
    if (!result.ok) {
      return (
        <ClientPageFailure
          error={result.error}
          tenantId={session.data.tenant.id}
          module="payments"
        />
      );
    }
    order = result.data;
  }

  return <PaymentReturnModal order={order} />;
}
