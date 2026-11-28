import { permanentRedirect } from "next/navigation";

export default function LegacyModulesPage() {
  permanentRedirect("/admin/system");
}
