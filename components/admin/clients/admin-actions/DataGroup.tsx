"use client";

import { useState } from "react";
import { DeleteCustomerDialog } from "@/components/admin/clients/admin-actions/DeleteCustomerDialog";
import { DuplicateSetupDialog } from "@/components/admin/clients/admin-actions/DuplicateSetupDialog";
import { ExportCustomerDialog } from "@/components/admin/clients/admin-actions/ExportCustomerDialog";
import { ExportDataDialog } from "@/components/admin/clients/admin-actions/ExportDataDialog";
import { ImportContactsDialog } from "@/components/admin/clients/admin-actions/ImportContactsDialog";
import { MergeContactsDialog } from "@/components/admin/clients/admin-actions/MergeContactsDialog";
import { ActionPanel } from "@/components/admin/clients/admin-actions/ActionPanel";
import { Button } from "@/components/ui/Button";
import { Database } from "lucide-react";

type DialogKind = "import" | "merge" | "export" | "exportCustomer" | "delete" | "duplicate" | null;

export function DataGroup({ tenantId, businessName }: { tenantId: string; businessName: string }) {
  const [dialog, setDialog] = useState<DialogKind>(null);
  const close = () => setDialog(null);

  return (
    <ActionPanel
      icon={Database}
      title="Data"
      description="Export, import, merge, or delete the client's records."
    >

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setDialog("import")}>
          Import contacts
        </Button>
        <Button variant="secondary" onClick={() => setDialog("merge")}>
          Merge duplicate contacts
        </Button>
        <Button variant="secondary" onClick={() => setDialog("export")}>
          Export client data
        </Button>
        <Button variant="secondary" onClick={() => setDialog("exportCustomer")}>
          Export a customer&apos;s data
        </Button>
        <Button variant="danger" onClick={() => setDialog("delete")}>
          Delete a customer&apos;s data
        </Button>
        <Button variant="secondary" onClick={() => setDialog("duplicate")}>
          Duplicate setup
        </Button>
        <Button variant="secondary" href={`/admin/clients/${tenantId}/deleted`}>
          View deleted records
        </Button>
      </div>

      <ImportContactsDialog tenantId={tenantId} open={dialog === "import"} onClose={close} />
      <MergeContactsDialog tenantId={tenantId} open={dialog === "merge"} onClose={close} />
      <ExportDataDialog tenantId={tenantId} open={dialog === "export"} onClose={close} />
      <ExportCustomerDialog
        tenantId={tenantId}
        open={dialog === "exportCustomer"}
        onClose={close}
      />
      <DeleteCustomerDialog tenantId={tenantId} open={dialog === "delete"} onClose={close} />
      <DuplicateSetupDialog
        tenantId={tenantId}
        businessName={businessName}
        open={dialog === "duplicate"}
        onClose={close}
      />
    </ActionPanel>
  );
}
