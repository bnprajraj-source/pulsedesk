import { useState } from "react";
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from "@pulsedesk/shared/constants";
import type { Ticket } from "@pulsedesk/shared/types";
import { api, errorMessage } from "../../services/api";
import { useApi } from "../../hooks/useApi";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import { Modal } from "../common/Modal";

interface EngineerRow {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

interface TicketFormModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (ticket: Ticket) => void;
}

export function TicketFormModal({ open, onClose, onCreated }: TicketFormModalProps) {
  const { role } = useAuth();
  const toast = useToast();
  const canAssign = role === "ADMIN" || role === "ENGINEER";

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("General");
  const [priority, setPriority] = useState<string>("Medium");
  const [description, setDescription] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const engineers = useApi<EngineerRow[]>(
    () => (open && canAssign ? api.get<EngineerRow[]>("/api/engineers") : Promise.resolve([])),
    [open, canAssign],
  );

  const reset = () => {
    setTitle("");
    setCategory("General");
    setPriority("Medium");
    setDescription("");
    setAssigneeId("");
    setFieldError(null);
    setFormError(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const submit = async () => {
    const trimmed = title.trim();
    if (trimmed.length < 3) {
      setFieldError("Title must be at least 3 characters.");
      return;
    }
    setFieldError(null);
    setFormError(null);
    setSubmitting(true);
    try {
      const ticket = await api.post<Ticket>("/api/tickets", {
        title: trimmed,
        description: description.trim() || null,
        category,
        priority,
        assignee_id: assigneeId || null,
      });
      toast.success(`Ticket #${ticket.number} created`);
      reset();
      onCreated(ticket);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="New ticket"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={close} disabled={submitting}>
            Cancel
          </button>
          <button type="button" className="btn" onClick={() => void submit()} disabled={submitting}>
            {submitting ? "Creating…" : "Create ticket"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {formError ? (
          <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-600 dark:text-red-400">
            {formError}
          </div>
        ) : null}

        <div>
          <label className="label" htmlFor="tf-title">
            Title <span className="normal-case tracking-normal text-red-500">(required)</span>
          </label>
          <input
            id="tf-title"
            className="input"
            placeholder="Short summary of the issue"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? "tf-title-error" : undefined}
            autoFocus
          />
          {fieldError ? (
            <p id="tf-title-error" className="mt-1 text-[12px] text-red-500">
              {fieldError}
            </p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="tf-category">
              Category
            </label>
            <select id="tf-category" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              {TICKET_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="tf-priority">
              Priority
            </label>
            <select id="tf-priority" className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
              {TICKET_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        {canAssign ? (
          <div>
            <label className="label" htmlFor="tf-assignee">
              Assign to <span className="normal-case tracking-normal text-muted">(optional)</span>
            </label>
            <select id="tf-assignee" className="input" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Unassigned — support queue</option>
              {(engineers.data ?? []).map((engineer) => (
                <option key={engineer.id} value={engineer.id}>
                  {engineer.full_name} ({engineer.email})
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div>
          <label className="label" htmlFor="tf-description">
            Description <span className="normal-case tracking-normal text-muted">(optional)</span>
          </label>
          <textarea
            id="tf-description"
            className="input min-h-[110px] resize-y"
            placeholder="Steps to reproduce, error messages, affected users…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </div>
    </Modal>
  );
}
