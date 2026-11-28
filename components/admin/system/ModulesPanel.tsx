import { Boxes } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { MODULES } from "@/lib/modules";
import { getServerSupabase } from "@/lib/supabase/server";

export async function ModulesPanel() {
  const supabase = await getServerSupabase();
  if (!supabase) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const { data, error } = await supabase
    .from("tenant_modules")
    .select("module_id, tenant_id")
    .eq("enabled", true);

  if (error) {
    return (
      <ErrorBox
        error={{
          code: "CRM_UNAUTHORIZED",
          message: `Module enablement counts could not be read. ${error.message}`,
        }}
        showCode
      />
    );
  }

  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const id = row.module_id as string;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <h2 className="text-lg font-medium text-ink">Modules</h2>
        <InfoPopover
          title="Modules"
          label="Modules"
          body="Every module in the platform, and which tenants have it on. Change the default for new tenants here. To enable a module for one tenant, open that tenant."
        />
      </div>

      <Card>
        <CardHeader title="Registry" description="Category, default state, and how many tenants have it on." />
        <CardBody flush>
          {MODULES.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={Boxes}
                title="No modules registered"
                description="Add one to lib/modules.ts."
              />
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {MODULES.map((module) => (
                <li key={module.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-ink">{module.name}</p>
                    <Badge>{module.category}</Badge>
                    {module.defaultEnabled ? <Badge tone="ok">Default</Badge> : <Badge tone="neutral">Add-on</Badge>}
                    {module.alwaysOn ? <Badge tone="warn">Always on</Badge> : null}
                    <span className="ml-auto text-xs tabular-nums text-muted">
                      {counts.get(module.id) ?? 0} tenants
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm text-muted">{module.description}</p>
                  <p className="mt-1 font-mono text-[11px] text-muted">
                    {module.id} · tables: {module.tables.join(", ") || "none"} · workflows:{" "}
                    {module.workflows.join(", ") || "none"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </>
  );
}
