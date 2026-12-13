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
  return <>
    <PageHeader backHref={back} breadcrumbs={[{label:"Bookings",href:back},{label:"Booking details"}]}/>
    <Card className="mb-4"><CardBody className="flex flex-wrap items-center gap-4">
      <CalendarDays className="size-12 rounded-control border border-hairline bg-raised p-3 text-accent" aria-hidden/>
      <hgroup className="min-w-0 flex-1"><h1 className="break-words text-xl font-semibold text-ink">{booking.title}</h1>
        <p className="mt-1 text-sm text-muted">{appointmentWhen(booking,zone)}</p></hgroup>
      <Badge tone={STATUS_TONE[booking.status]}>{statusLegendLabel(booking.status)}</Badge>
    </CardBody></Card>
    <section className="grid gap-4 md:grid-cols-2">
      <Card><CardHeader className="bg-raised" title={<span className="flex items-center gap-2"><CalendarDays className="size-4 text-accent"/>Appointment</span>} action={booking.is_test?<Badge tone="warn">Test</Badge>:undefined}/>
        <CardBody className="border-t border-hairline"><FactList rows={[
          ...(booking.ends_at?[["Ends at",formatDateTime(booking.ends_at,zone)] as [string,string]]:[]),
          ["Meeting method",booking.meeting_method?.label??"Not set"],
          ...(booking.meeting_method?.details?[["Meeting details",booking.meeting_method.details] as [string,string]]:[]),
          ["Created",formatDateTime(booking.created_at,zone)]
        ]}/></CardBody></Card>
      <Card><CardHeader className="bg-raised" title={<span className="flex items-center gap-2"><ContactRound className="size-4 text-accent"/>Customer</span>}/>
        <CardBody className="border-t border-hairline"><FactList rows={[["Name",booking.contact?.name??"Unavailable"],["Phone",booking.contact?.phone??"Not provided"],["Email",booking.contact?.email??"Not provided"]]}/>
          {booking.contact&&<Link className="mt-4 inline-block text-sm text-accent" href={`/contacts/${booking.contact.id}`}>Open contact</Link>}
        </CardBody></Card>
    </section>
    {booking.notes&&<Card className="mt-4"><CardHeader title="Booking notes" info={<StickyNote className="size-4 text-accent"/>}/><CardBody className="whitespace-pre-wrap break-words border-t border-hairline">{booking.notes}</CardBody></Card>}
  </>;
}
