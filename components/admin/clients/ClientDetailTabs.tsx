import { DetailTabs } from "@/components/shared/DetailTabs";
import { CLIENT_TABS, type ClientTab } from "@/lib/clients/tabs";

export function ClientDetailTabs({ active, basePath }: { active: ClientTab; basePath: string }) {
  return (
    // Seven tabs need about 714 px. The strip wraps whenever its column is
    // narrower (phones and small tablets) and stays one row when it fits.
    <div className="min-w-0 [&_.astryx-tab-strip]:w-full [&_.astryx-tab-strip]:flex-wrap max-md:[&_.astryx-tab]:min-h-11">
      <DetailTabs active={active} basePath={basePath} tabs={CLIENT_TABS} />
    </div>
  );
}
