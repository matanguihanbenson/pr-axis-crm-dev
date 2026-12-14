"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { SearchablePicker } from "@/components/shared/SearchablePicker";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Plus } from "lucide-react";
import { Modal } from "@/components/shared/Modal";
import { Input, Select } from "@/components/ui/Input";
import { createTaskAction, searchTaskTargets } from "@/app/(client)/tasks/actions";
import { toastFailed } from "@/lib/toast";

type TargetChoice = { id: string; label: string; description?: string };

const NO_OWNER = { value: "", label: "No owner" };

export function TaskForm({
  today,
  owners,
  person,
  openHref,
}: {
  today: string;
  person?: TargetChoice;
  openHref: string;
  owners: Array<{ id: string; label: string }>;
}) {
  const [open, setOpen] = useState(false);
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
    const [kind, id] = (person ?? target)?.id.split(":") ?? [];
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
      setOpen(false);
      router.push(openHref);
      router.refresh();
    });
  }

  return (
    <>
      <Button size="sm" variant="primary" icon={<Plus aria-hidden />} onClick={() => setOpen(true)}>
        Add task
      </Button>
      <Modal
        open={open}
        onClose={() => { if (!pending) setOpen(false); }}
        title="Add a task"
        description={person ? `For ${person.label}` : "What to do, the day it is due, and who owns it."}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" form="new-task" variant="primary" disabled={pending}>
              {pending ? "Adding" : "Add task"}
            </Button>
          </>
        }
      >
        <form id="new-task" onSubmit={submit} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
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
          {!person && (
            <section className="sm:col-span-2">
              <SearchablePicker
                label="Belongs to"
                placeholder="No link"
                value={target}
                load={searchTaskTargets}
                onSelect={setTarget}
                hint="A person, a company or a deal. Optional."
              />
            </section>
          )}
          {error && <p role="alert" className="text-xs text-danger sm:col-span-2">{error}</p>}
        </form>
      </Modal>
    </>
  );
}
