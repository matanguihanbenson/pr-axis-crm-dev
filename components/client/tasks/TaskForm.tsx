"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { SearchablePicker } from "@/components/shared/SearchablePicker";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { createTaskAction, searchTaskTargets } from "@/app/(client)/tasks/actions";
import { toastFailed } from "@/lib/toast";

type TargetChoice = { id: string; label: string; description?: string };

const NO_OWNER = { value: "", label: "No owner" };

/**
 * One plain form. Every field is a native control or the shared picker, so a
 * keyboard alone fills it and a 320 wide screen stacks it without a sideways
 * scroll.
 */
export function TaskForm({
  today,
  owners,
}: {
  today: string;
  owners: Array<{ id: string; label: string }>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(today);
  const [owner, setOwner] = useState("");
  const [target, setTarget] = useState<TargetChoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError("Add a title for this task.");
      return;
    }
    const [kind, id] = target ? target.id.split(":") : [];
    start(async () => {
      const result = await createTaskAction({
        title,
        dueDate: due,
        owner: owner || null,
        target:
          kind === "person" || kind === "company" || kind === "deal"
            ? { kind, id }
            : null,
      });
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("add the task", result.error));
        return;
      }
      toast.success("Task added");
      setTitle("");
      setTarget(null);
      setOwner("");
      setDue(today);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader
        title="Add a task"
        description="What to do, the day it is due, and who owns it."
      />
      <CardBody className="border-t border-hairline">
        <form onSubmit={submit} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Task"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Ring the supplier"
            maxLength={200}
            required
            className="sm:col-span-2"
          />
          <DateInput
            label="Due"
            value={(due || undefined) as ISODateString | undefined}
            onChange={(value) => setDue(value ?? today)}
            isRequired
          />
          <Select
            label="Owner"
            value={owner}
            options={[NO_OWNER, ...owners.map((row) => ({ value: row.id, label: row.label }))]}
            onChange={setOwner}
          />
          <div className="sm:col-span-2">
            <SearchablePicker
              label="Belongs to"
              placeholder="No link"
              value={target}
              load={searchTaskTargets}
              onSelect={setTarget}
              hint="A person, a company or a deal. Optional."
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Adding" : "Add task"}
            </Button>
            {error ? (
              <p role="alert" className="text-xs text-danger">
                {error}
              </p>
            ) : null}
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
