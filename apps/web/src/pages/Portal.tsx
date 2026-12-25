import { useState } from "react";
import { Link } from "react-router-dom";
import { Activity, CheckCircle2, ClipboardCopy, LifeBuoy, Search, Send, ShieldCheck } from "lucide-react";
import type { PortalRequestStatus } from "@pulsedesk/shared/types";
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from "@pulsedesk/shared/constants";
import { api, errorMessage } from "../services/api";
import { formatDateTime } from "../utils/format";
import { Pill } from "../components/common/Badge";
import type { PillTone } from "../components/common/Badge";

const STATUS_TONES: Record<string, PillTone> = {
  Submitted: "blue",
  "In Review": "amber",
  "In Progress": "indigo",
  Resolved: "emerald",
  Closed: "gray",
};

interface Submitted {
  reference: string;
  status: PortalRequestStatus;
  created_at: string;
}

interface Tracked {
  reference: string;
  name: string;
  subject: string;
  description: string;
  category: string;
  status: PortalRequestStatus;
  priority: string;
  created_at: string;
  updated_at: string;
}

const EMPTY_FORM = {
  name: "",
  email: "",
  subject: "",
  description: "",
  category: "General",
  priority: "Medium",
};

/** Public self-service customer portal — submit and track requests without an account. */
export default function Portal() {
  const [tab, setTab] = useState<"submit" | "track">("submit");

  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<Submitted | null>(null);
  const [copied, setCopied] = useState(false);

  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [tracked, setTracked] = useState<Tracked | null>(null);

  const submit = async () => {
    if (form.name.trim().length < 2) {
      setFormError("Please enter your name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setFormError("Please enter a valid email address.");
      return;
    }
    if (form.subject.trim().length < 3) {
      setFormError("Subject must be at least 3 characters.");
      return;
    }
    if (form.description.trim().length < 10) {
      setFormError("Please describe the issue in at least 10 characters.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await api.post<Submitted>("/api/public/portal/requests", {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        subject: form.subject.trim(),
        description: form.description.trim(),
        category: form.category,
        priority: form.priority,
      });
      setSubmitted(result);
      setForm(EMPTY_FORM);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const track = async () => {
    if (reference.trim().length < 3) {
      setTrackError("Enter the reference you received, e.g. SR-1A2B3C4D.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setTrackError("Enter the email address used when submitting the request.");
      return;
    }
    setTracking(true);
    setTrackError(null);
    setTracked(null);
    try {
      const result = await api.get<Tracked>(
        `/api/public/portal/requests/${encodeURIComponent(reference.trim().toUpperCase())}`,
        { email: email.trim().toLowerCase() },
      );
      setTracked(result);
    } catch (error) {
      setTrackError(errorMessage(error, "No request matches that reference and email"));
    } finally {
      setTracking(false);
    }
  };

  const copyReference = async () => {
    if (!submitted) return;
    try {
      await navigator.clipboard.writeText(submitted.reference);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard may be unavailable */
    }
  };

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-2xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <Link to="/portal" className="flex items-center gap-2.5">
            <span className="logo-mark h-9 w-9 rounded-xl">
              <Activity size={19} />
            </span>
            <span className="font-display text-[17px] font-bold tracking-tight">PulseDesk Help Portal</span>
          </Link>
          <div className="flex items-center gap-2 text-[13px]">
            <Link to="/status" className="btn-ghost inline-flex items-center gap-1.5">
              <ShieldCheck size={14} /> System status
            </Link>
            <Link to="/login" className="btn-ghost inline-flex items-center gap-1.5">
              Staff sign in
            </Link>
          </div>
        </header>

        <div className="mb-5 flex gap-1 rounded-lg border border-line bg-surface p-1">
          <button
            type="button"
            onClick={() => setTab("submit")}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
              tab === "submit" ? "bg-accent text-white" : "text-muted hover:text-ink"
            }`}
          >
            <Send size={14} /> Submit a request
          </button>
          <button
            type="button"
            onClick={() => setTab("track")}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
              tab === "track" ? "bg-accent text-white" : "text-muted hover:text-ink"
            }`}
          >
            <Search size={14} /> Track a request
          </button>
        </div>

        {tab === "submit" ? (
          submitted ? (
            <div className="card space-y-4 p-6 text-center">
              <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                <CheckCircle2 size={24} />
              </span>
              <div>
                <h1 className="font-display text-lg font-bold">Request submitted</h1>
                <p className="mt-1 text-[13px] text-muted">
                  Keep this reference — you'll need it together with your email to track progress.
                </p>
              </div>
              <div className="mx-auto flex items-center gap-2 rounded-lg border border-line bg-bg/60 px-4 py-2.5">
                <span className="font-mono text-[16px] font-bold tracking-wider text-accent">{submitted.reference}</span>
                <button
                  type="button"
                  className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface hover:text-ink"
                  onClick={() => void copyReference()}
                  aria-label="Copy reference"
                >
                  <ClipboardCopy size={15} />
                </button>
              </div>
              {copied ? <p className="text-[12px] text-emerald-500">Copied to clipboard.</p> : null}
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setReference(submitted.reference);
                    setTab("track");
                    setSubmitted(null);
                  }}
                >
                  Track this request
                </button>
                <button type="button" className="btn-ghost" onClick={() => setSubmitted(null)}>
                  Submit another
                </button>
              </div>
            </div>
          ) : (
            <div className="card space-y-4 p-6">
              <div>
                <h1 className="font-display text-lg font-bold">How can we help?</h1>
                <p className="mt-1 text-[13px] text-muted">
                  Describe your issue and our service desk team will get back to you by email.
                </p>
              </div>
              {formError ? (
                <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-500" role="alert">
                  {formError}
                </p>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="portal-name">
                    Your name *
                  </label>
                  <input
                    id="portal-name"
                    className="input"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="portal-email">
                    Email *
                  </label>
                  <input
                    id="portal-email"
                    type="email"
                    className="input"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="portal-subject">
                  Subject *
                </label>
                <input
                  id="portal-subject"
                  className="input"
                  placeholder="Brief summary of the issue"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="portal-category">
                    Category
                  </label>
                  <select
                    id="portal-category"
                    className="input"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  >
                    {TICKET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="portal-priority">
                    Priority
                  </label>
                  <select
                    id="portal-priority"
                    className="input"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  >
                    {TICKET_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="portal-description">
                  Description *
                </label>
                <textarea
                  id="portal-description"
                  className="input min-h-[140px] resize-y"
                  placeholder="What happened? What did you expect? Any error messages?"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>
              <button type="button" className="btn inline-flex items-center gap-1.5" disabled={submitting} onClick={() => void submit()}>
                <Send size={15} /> {submitting ? "Submitting…" : "Submit request"}
              </button>
            </div>
          )
        ) : (
          <div className="space-y-4">
            <div className="card space-y-4 p-6">
              <div>
                <h1 className="font-display text-lg font-bold">Track your request</h1>
                <p className="mt-1 text-[13px] text-muted">Enter the reference we gave you and the email you used.</p>
              </div>
              {trackError ? (
                <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-500" role="alert">
                  {trackError}
                </p>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="track-reference">
                    Reference
                  </label>
                  <input
                    id="track-reference"
                    className="input font-mono uppercase"
                    placeholder="SR-1A2B3C4D"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="track-email">
                    Email
                  </label>
                  <input
                    id="track-email"
                    type="email"
                    className="input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>
              <button type="button" className="btn inline-flex items-center gap-1.5" disabled={tracking} onClick={() => void track()}>
                <Search size={15} /> {tracking ? "Looking up…" : "Track request"}
              </button>
            </div>

            {tracked ? (
              <div className="card space-y-4 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-[12px] font-medium text-accent">{tracked.reference}</p>
                    <h2 className="font-display text-[16px] font-bold">{tracked.subject}</h2>
                  </div>
                  <Pill label={tracked.status} tone={STATUS_TONES[tracked.status] ?? "gray"} />
                </div>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-muted">{tracked.description}</p>
                <dl className="grid gap-3 border-t border-line pt-4 text-[13px] sm:grid-cols-2">
                  <div>
                    <dt className="caps">Category</dt>
                    <dd className="mt-1">{tracked.category}</dd>
                  </div>
                  <div>
                    <dt className="caps">Priority</dt>
                    <dd className="mt-1">{tracked.priority}</dd>
                  </div>
                  <div>
                    <dt className="caps">Submitted</dt>
                    <dd className="mt-1">{formatDateTime(tracked.created_at)}</dd>
                  </div>
                  <div>
                    <dt className="caps">Last updated</dt>
                    <dd className="mt-1">{formatDateTime(tracked.updated_at)}</dd>
                  </div>
                </dl>
              </div>
            ) : null}
          </div>
        )}

        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted">
          <LifeBuoy size={12} /> PulseDesk self-service portal
        </p>
      </div>
    </div>
  );
}
