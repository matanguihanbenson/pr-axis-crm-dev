import { permanentRedirect } from "next/navigation";

export default function LegacyAuditPage() {
  permanentRedirect("/admin/system?tab=audit-log");
}
