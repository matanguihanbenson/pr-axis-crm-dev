import { DetailTabs } from "@/components/shared/DetailTabs";
import { CLIENT_TABS, type ClientTab } from "@/lib/clients/tabs";

export function ClientDetailTabs({ active, basePath }: { active: ClientTab; basePath: string }) {
  return <DetailTabs active={active} basePath={basePath} tabs={CLIENT_TABS} />;
}
