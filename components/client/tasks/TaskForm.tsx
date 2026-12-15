"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { SearchablePicker } from "@/components/shared/SearchablePicker";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Pencil, Plus } from "lucide-react";
import { Modal } from "@/components/shared/Modal";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { createTaskAction, editTaskAction, searchTaskTargets } from "@/app/(client)/tasks/actions";
import type { TaskListItem } from "@/lib/db/tasks";
import { toastFailed } from "@/lib/toast";

type TargetChoice = { id: string; label: string; description?: string };

const NO_OWNER = { value: "", label: "No owner" };

export function TaskForm({
  today,
  owners,
  person,
  project,
  openHref,
  task,
}: {
  today: string;
  person?: TargetChoice;
  project?: TargetChoice;
  openHref: string;
  owners: Array<{ id: string; label: string }>;
  task?: TaskListItem;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(task?.title ?? "");
  const [due, setDue] = useState(task?.due_date ?? today);
  const [note, setNote] = useState(task?.note ?? "");
  const [owner, setOwner] = useState(task?.owner ?? "");
  const [target, setTarget] = useState<TargetChoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  function editTarget(): TargetChoice | null {
    if (task?.opportunity) return { id: `deal:${task.opportunity.id}`, label: task.opportunity.title };
    if (task?.contact) return { id: `person:${task.contact.id}`, label: task.contact.name };
    if (task?.company) return { id: `company:${task.company.id}`, label: task.company.name };
    if (task?.project) return { id: `project:${task.project.id}`, label: task.project.name };
    return null;
  }

  function openForm() {
    setTitle(task?.title ?? "");
    setDue(task?.due_date ?? today);
    setNote(task?.note ?? "");
    setOwner(task?.owner ?? "");
    setTarget(editTarget());
    setError(null);
    setOpen(true);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError("Add a title for this task.");
      return;
    }
    const [kind, id] = (project ?? person ?? target)?.id.split(":") ?? [];
    start(async () => {
      const input = {
        title,
        dueDate: due,
        note: note.trim() || null,
        owner: owner || null,
        target:
          kind === "person" || kind === "company" || kind === "deal" || kind === "project"
            ? { kind, id }
            : null,
      };
      const result = task
        ? await editTaskAction(task.id, task.updated_at, input)
        : await createTaskAction(input);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed(task ? "update the task" : "add the task", result.error));
        return;
      }
      toast.success(task ? "Task updated" : "Task added", task ? `${title} was updated.` : undefined);
      setTitle("");
      setNote("");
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
      <Button size="sm" variant={task ? "secondary" : "primary"} icon={task ? <Pencil aria-hidden /> : <Plus aria-hidden />} onClick={openForm}>
        {task ? "Edit task" : "Add task"}
      </Button>
      <Modal
        open={open}
        onClose={() => { if (!pending) setOpen(false); }}
        title={task ? "Edit task" : "Add a task"}
        description={person || project ? `For ${(person ?? project)?.label}` : "What to do, the day it is due, and who owns it."}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" form="new-task" variant="primary" disabled={pending}>
              {pending ? "Saving" : task ? "Save changes" : "Add task"}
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
          <Textarea
            label="Notes"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            rows={3}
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
          {!person && !project && (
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
