import { notFound } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { CalendarDays, ContactRound, StickyNote } from "lucide-react";
import { bookingQuery, readBookingFilters } from "@/lib/booking-filters";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { FactList } from "@/components/shared/FactList";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { appointmentWhen, STATUS_TONE, statusLegendLabel } from "@/features/appointment/schedule";
import { requireModuleEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { getBookingDetail } from "@/lib/db/appointments";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils/format";

export const metadata = {title:"Booking details"};

export default async function BookingDetails({params,searchParams}:{
  params:Promise<{id:string}>;searchParams:Promise<{page?:string}>;
}) {
  const session=await getClientSession();
  if(!session.ok)return <ClientPageFailure error={session.error}/>;
  const {tenant}=session.data;
  await requireModuleEnabled(tenant.id,"booking_page");
  const {id}=await params;
  if(!z.uuid().safeParse(id).success)notFound();
  const db=await getServerSupabase();
  if(!db)return <ClientPageFailure error={{code:"CRM_CONFIG_MISSING"}}/>;
  const result=await getBookingDetail(db,tenant.id,id);
  if(!result.ok)return <ClientPageFailure error={result.error} tenantId={tenant.id} module="booking_page"/>;
  const booking=result.data;
  if(!booking)notFound();
  const paramsQuery=await searchParams;
  const page=z.coerce.number().int().positive().catch(1).parse(paramsQuery.page);
  const back="/booking"+bookingQuery(readBookingFilters(paramsQuery),page);
  const zone=tenant.timezone??undefined;
  return (
    <>
      <PageHeader
        backHref={back}
        breadcrumbs={[{ label: "Bookings", href: back }, { label: "Booking details" }]}
      />
      <section className="mb-4 flex flex-wrap items-center gap-2">
        <hgroup className="mr-auto min-w-0">
          <h1 className="text-lg font-semibold wrap-anywhere text-ink">{booking.title}</h1>
          <p className="text-sm text-muted">{appointmentWhen(booking, zone)}</p>
        </hgroup>
        <Badge tone={STATUS_TONE[booking.status]}>{statusLegendLabel(booking.status)}</Badge>
        {booking.is_test ? <Badge tone="warn">Test</Badge> : null}
      </section>
      <section className="grid min-w-0 grid-cols-1 items-start gap-4 break-words lg:grid-cols-2">
        <Card>
          <CardHeader title="Appointment" icon={<CalendarDays className="size-4" aria-hidden />} />
          <CardBody className="border-t border-hairline">
            <FactList
              rows={[
                ...(booking.ends_at ? [["Ends at", formatDateTime(booking.ends_at, zone)] as [string, string]] : []),
                ["Meeting method", booking.meeting_method?.label ?? "Not set"],
                ...(booking.staff_name ? [["Handled by", booking.staff_name] as [string, string]] : []),
                ...(booking.meeting_method?.details ? [["Meeting details", booking.meeting_method.details] as [string, string]] : []),
                ["Created", formatDateTime(booking.created_at, zone)],
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Customer"
            icon={<ContactRound className="size-4" aria-hidden />}
            action={booking.contact ? (
              <Link className="text-sm text-accent hover:underline" href={`/contacts/${booking.contact.id}`}>
                Open contact
              </Link>
            ) : null}
          />
          <CardBody className="border-t border-hairline">
            <FactList
              rows={[
                ["Name", booking.contact?.name ?? "Unavailable"],
                ["Phone", booking.contact?.phone ?? "Not provided"],
                ["Email", booking.contact?.email ?? "Not provided"],
              ]}
            />
          </CardBody>
        </Card>
        {booking.notes && (
          <Card className="lg:col-span-2">
            <CardHeader title="Booking notes" icon={<StickyNote className="size-4" aria-hidden />} />
            <CardBody className="whitespace-pre-wrap break-words border-t border-hairline text-sm">
              {booking.notes}
            </CardBody>
          </Card>
        )}
      </section>
    </>
  );
}
