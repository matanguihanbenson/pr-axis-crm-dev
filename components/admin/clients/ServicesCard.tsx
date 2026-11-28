"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Package } from "lucide-react";
import { addServiceAction, removeServiceAction } from "@/app/(admin)/admin/clients/actions";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";

export function ServicesCard({ tenantId, services }: { tenantId: string; services: string[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const add = () => {
    setError(null);
    startTransition(async () => {
      const result = await addServiceAction(tenantId, name);
      if (result.error) {
        setError(result.error);
        return;
      }
      setName("");
      router.refresh();
    });
  };

  return (
    <Card>
      <CardHeader
        title="Services"
        description="What this client offers, from their onboarding answers."
        info={
          <InfoPopover
            title="Services"
            label="services"
            body="The services this client offers, from their onboarding answers. Add or remove them here. The client can add or remove them in their own app Settings too."
          />
        }
      />
      <CardBody className="space-y-4">
        {services.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No services yet."
            description="Add one below, or the client adds them in onboarding."
          />
        ) : (
          <ul className="divide-y divide-hairline">
            {services.map((service) => (
              <li key={service} className="flex items-center justify-between gap-3 py-2">
                <span className="text-sm text-ink">{service}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    setError(null);
                    startTransition(async () => {
                      const result = await removeServiceAction(tenantId, service);
                      if (result.error) setError(result.error);
                      else router.refresh();
                    });
                  }}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-end gap-2 border-t border-hairline pt-4">
          <div className="min-w-48 flex-1">
            <Input
              label="Add a service"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
            />
          </div>
          <Button variant="secondary" onClick={add} disabled={pending || name.trim() === ""}>
            Add
          </Button>
        </div>

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
