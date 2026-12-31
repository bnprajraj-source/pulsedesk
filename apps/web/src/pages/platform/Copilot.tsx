import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  MessageSquarePlus,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Ticket,
  User as UserIcon,
} from "lucide-react";
import type { CopilotReply, CopilotStatus } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { Card } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Spinner } from "../../components/common/Spinner";
import { useApi } from "../../hooks/useApi";
import { api, errorMessage } from "../../services/api";
import { useToast } from "../../context/ToastContext";
import { timeAgo } from "../../utils/format";
import { RichText } from "./ui";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  reply?: CopilotReply;
  created_at: string;
}

let localId = 0;
const nextLocalId = (prefix: string) => `${prefix}-${Date.now()}-${localId++}`;

export default function Copilot() {
  const status = useApi<CopilotStatus>(() => api.get("/api/copilot/status"), []);
  const toast = useToast();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [feedbackGiven, setFeedbackGiven] = useState<Record<string, "helpful" | "not_helpful">>({});
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  const send = async (raw: string) => {
    const message = raw.trim();
    if (message.length < 2 || sending) return;
    const userMessage: ChatMessage = { id: nextLocalId("u"), role: "user", content: message, created_at: new Date().toISOString() };
    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setSending(true);
    try {
      const reply = await api.post<CopilotReply>("/api/copilot/chat", { message });
      setMessages((prev) => [
        ...prev,
        { id: reply.id || nextLocalId("a"), role: "assistant", content: reply.content, reply, created_at: reply.created_at ?? new Date().toISOString() },
      ]);
      if (reply.created_ticket) {
        toast.success(`Ticket #${reply.created_ticket.number} created`);
      }
    } catch (err) {
      toast.error(errorMessage(err, "Copilot could not answer that"));
      setMessages((prev) => [
        ...prev,
        { id: nextLocalId("e"), role: "assistant", content: "I hit an error while processing that request. Please try again or rephrase the question.", created_at: new Date().toISOString() },
      ]);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const giveFeedback = async (messageId: string, rating: "helpful" | "not_helpful") => {
    setFeedbackGiven((prev) => ({ ...prev, [messageId]: rating }));
    try {
      await api.post("/api/aire/feedback", { rating, source: "Copilot", comment: rating === "helpful" ? "Copilot answer was helpful." : "Copilot answer was not helpful." });
      toast.success(rating === "helpful" ? "Thanks — feedback recorded" : "Thanks — AIRE will learn from this");
    } catch (err) {
      toast.error(errorMessage(err, "Could not record feedback"));
    }
  };

  const s = status.data;
  const examples = s?.example_prompts ?? [];

  return (
    <div>
      <PageHeader
        title="PulseDesk Copilot"
        subtitle="Grounded, explainable answers from your live operational data. Ask about servers, security, compliance, tickets, spend or ask it to raise a ticket for you."
        actions={
          messages.length > 0 ? (
            <button type="button" className="btn-ghost" onClick={() => setMessages([])}>
              <MessageSquarePlus size={15} /> New conversation
            </button>
          ) : undefined
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="flex min-h-[62vh] flex-col p-0">
          <div className="flex items-center justify-between gap-2 border-b border-line/60 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <Bot size={17} />
              </span>
              <div>
                <p className="text-[13px] font-semibold">Copilot</p>
                <p className="text-[11px] text-muted">{s ? s.message : "Connecting to reasoning engine…"}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {s ? <Pill label={s.mode === "llm" ? `${s.provider} · ${s.model ?? "LLM"}` : "Rules engine"} tone={s.mode === "llm" ? "indigo" : "blue"} /> : null}
              <Pill label="Grounded in live data" tone="emerald" />
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4" style={{ maxHeight: "56vh" }}>
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-4 py-6 text-center">
                <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/10 text-accent">
                  <Sparkles size={26} />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold">How can I help with IT operations today?</h2>
                  <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-muted">
                    I answer from your live devices, security events, compliance controls, patch posture, AIRE predictions, tickets and spend. Nothing is invented — every answer cites the facts it used.
                  </p>
                </div>
                <div className="grid w-full max-w-2xl gap-2 sm:grid-cols-2">
                  {examples.slice(0, 6).map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => send(prompt)}
                      className="rounded-xl border border-line/70 bg-bg/40 p-3 text-left text-[13px] transition-colors hover:border-accent/60 hover:bg-accent/5"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) =>
                message.role === "user" ? (
                  <div key={message.id} className="flex justify-end gap-2.5">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 text-[13px] leading-relaxed text-white shadow-sm">
                      {message.content}
                    </div>
                    <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted/15 text-muted">
                      <UserIcon size={14} />
                    </span>
                  </div>
                ) : (
                  <div key={message.id} className="flex gap-2.5">
                    <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
                      <Bot size={14} />
                    </span>
                    <div className="min-w-0 max-w-[90%] flex-1 space-y-2.5">
                      <div className="rounded-2xl rounded-tl-md border border-line/70 bg-bg/50 px-3.5 py-2.5">
                        <RichText text={message.content} />
                      </div>

                      {message.reply?.created_ticket ? (
                        <Link
                          to={`/tickets/${message.reply.created_ticket.id}`}
                          className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[13px] font-medium text-emerald-500 hover:bg-emerald-500/15"
                        >
                          <Ticket size={15} /> Ticket #{message.reply.created_ticket.number} created — {message.reply.created_ticket.title} <ArrowRight size={13} />
                        </Link>
                      ) : null}

                      {message.reply && message.reply.facts.length > 0 ? (
                        <div className="rounded-xl border border-line/60 bg-surface2/40 p-2.5">
                          <p className="caps mb-1.5 flex items-center gap-1.5">
                            <Database size={11} /> Verified facts used
                          </p>
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {message.reply.facts.map((fact, i) => (
                              <div key={`${message.id}-fact-${i}`} className="flex items-baseline justify-between gap-2 rounded-lg bg-bg/40 px-2 py-1 text-[11px]">
                                <span className="text-muted">{fact.label}</span>
                                <span className="text-right font-medium">{fact.value}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {message.reply && message.reply.actions.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {message.reply.actions.map((action, i) => (
                            <Link key={`${message.id}-act-${i}`} to={action.target} className="chip inline-flex items-center gap-1 hover:border-accent/60">
                              {action.label} <ArrowRight size={11} />
                            </Link>
                          ))}
                        </div>
                      ) : null}

                      {message.reply && message.reply.suggestions.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {message.reply.suggestions.slice(0, 4).map((suggestion) => (
                            <button
                              key={suggestion}
                              type="button"
                              onClick={() => send(suggestion)}
                              disabled={sending}
                              className="rounded-full border border-line/70 px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-accent/60 hover:text-accent disabled:opacity-50"
                            >
                              {suggestion}
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {message.reply ? (
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 size={11} className="text-emerald-500" /> {Math.round(message.reply.confidence * 100)}% confidence
                          </span>
                          <span>{message.reply.intent.replace(/_/g, " ")}</span>
                          <span>{timeAgo(message.created_at)}</span>
                          {feedbackGiven[message.id] ? (
                            <span className="inline-flex items-center gap-1 font-medium text-accent">
                              {feedbackGiven[message.id] === "helpful" ? <ThumbsUp size={11} /> : <ThumbsDown size={11} />} Feedback recorded
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <button type="button" className="rounded p-1 hover:bg-bg hover:text-emerald-500" aria-label="Helpful" onClick={() => giveFeedback(message.id, "helpful")}>
                                <ThumbsUp size={12} />
                              </button>
                              <button type="button" className="rounded p-1 hover:bg-bg hover:text-red-500" aria-label="Not helpful" onClick={() => giveFeedback(message.id, "not_helpful")}>
                                <ThumbsDown size={12} />
                              </button>
                            </span>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ),
              )
            )}
            {sending ? (
              <div className="flex gap-2.5">
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
                  <Bot size={14} />
                </span>
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md border border-line/70 bg-bg/50 px-3.5 py-2.5 text-[13px] text-muted">
                  <Spinner size={14} className="text-accent" /> Correlating live facts…
                </div>
              </div>
            ) : null}
            <div ref={bottomRef} />
          </div>

          <form
            className="border-t border-line/60 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                className="input min-h-[44px] flex-1 resize-none py-2.5"
                rows={1}
                placeholder="Ask Copilot — e.g. “Why is srv-1 unhealthy?” or “Create a ticket for VPN issues”"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
              />
              <button type="submit" className="btn h-[44px] px-4" disabled={sending || input.trim().length < 2}>
                <Send size={15} /> Send
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-muted">Enter to send · Shift+Enter for a new line · answers are grounded in verified facts, not guesses.</p>
          </form>
        </Card>

        <div className="space-y-4">
          <Card>
            <p className="caps mb-2">Capabilities</p>
            <ul className="space-y-2">
              {(s?.capabilities ?? []).map((cap) => (
                <li key={cap} className="flex items-start gap-2 text-xs leading-relaxed text-muted">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-500" />
                  {cap}
                </li>
              ))}
              {!s ? <li className="text-xs text-muted">Loading capabilities…</li> : null}
            </ul>
          </Card>
          <Card>
            <p className="caps mb-2">Try asking</p>
            <div className="space-y-1.5">
              {(examples.length > 0 ? examples : ["What needs my attention today?", "Summarize security posture", "Create a ticket for a VPN outage"]).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => send(prompt)}
                  className="flex w-full items-start gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs text-muted transition-colors hover:bg-bg hover:text-ink"
                >
                  <ArrowRight size={12} className="mt-0.5 shrink-0" />
                  {prompt}
                </button>
              ))}
            </div>
          </Card>
          <Card tinted>
            <p className="text-xs font-semibold">Safety first</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Generated scripts are always review-only. Changes to infrastructure run through AIRE playbooks or approved runbooks with human approval gates and audit trails.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
