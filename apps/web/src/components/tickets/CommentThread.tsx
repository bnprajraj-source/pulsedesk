import { useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { TicketComment } from "@pulsedesk/shared/types";
import { useAuth } from "../../context/AuthContext";
import { initials, timeAgo } from "../../utils/format";
import { EmptyState } from "../common/EmptyState";
import { SkeletonText } from "../common/Skeleton";
import { MessageSquare } from "lucide-react";

interface CommentThreadProps {
  comments: TicketComment[];
  loading: boolean;
  posting: boolean;
  onPost: (body: string) => Promise<void>;
}

export function CommentThread({ comments, loading, posting, onPost }: CommentThreadProps) {
  const { profile } = useAuth();
  const [draft, setDraft] = useState("");

  const submit = async () => {
    const text = draft.trim();
    if (!text || posting) return;
    setDraft("");
    try {
      await onPost(text);
    } catch {
      setDraft(text); // restore on failure so nothing is lost
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <section className="card p-4" aria-label="Conversation">
      <h2 className="caps mb-3">Conversation</h2>

      {loading ? (
        <SkeletonText lines={4} />
      ) : comments.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No comments yet"
          hint="Start the conversation — mention what you tried or ask for more details."
        />
      ) : (
        <ul className="space-y-4">
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-3">
              <span
                className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[12px] font-semibold text-accent"
                aria-hidden="true"
              >
                {initials(comment.author?.full_name)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[13px] font-medium">{comment.author?.full_name ?? "Unknown user"}</span>
                  <span className="text-[11px] text-muted">{timeAgo(comment.created_at)}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink/90">{comment.body}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 border-t border-line pt-4">
        <label className="label" htmlFor="comment-draft">
          Add a comment
        </label>
        <textarea
          id="comment-draft"
          className="input min-h-[84px] resize-y"
          placeholder="Write a reply…  (⌘/Ctrl + Enter to send)"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={posting}
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-[11px] text-muted">
            Signed in as {profile?.full_name ?? "—"}
          </p>
          <button type="button" className="btn px-3 py-1.5 text-[13px]" disabled={posting || draft.trim().length === 0} onClick={() => void submit()}>
            {posting ? "Sending…" : "Comment"}
          </button>
        </div>
      </div>
    </section>
  );
}
