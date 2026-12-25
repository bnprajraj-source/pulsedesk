import { useState } from "react";
import { BookOpen, Eye, Pencil, Plus, Search, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import type { KbArticle, Paginated } from "@pulsedesk/shared/types";
import { KB_CATEGORIES } from "@pulsedesk/shared/constants";
import { api, errorMessage } from "../../services/api";
import { useApi } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { PageHeader } from "../../components/common/PageHeader";
import { EmptyState } from "../../components/common/EmptyState";
import { ErrorState } from "../../components/common/ErrorState";
import { Skeleton } from "../../components/common/Skeleton";
import { Modal } from "../../components/common/Modal";
import { Pagination } from "../../components/common/Pagination";
import { Pill } from "../../components/common/Badge";
import { formatDate, timeAgo } from "../../utils/format";

interface EditorForm {
  title: string;
  category: string;
  body: string;
  tags: string;
  is_published: boolean;
}

const EMPTY_FORM: EditorForm = { title: "", category: "General", body: "", tags: "", is_published: false };
const STAFF = new Set(["ADMIN", "ENGINEER"]);

export default function Knowledge() {
  const { role } = useAuth();
  const toast = useToast();
  const canEdit = role ? STAFF.has(role) : false;
  const canDelete = role === "ADMIN";

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [publishedFilter, setPublishedFilter] = useState("");
  const [page, setPage] = useState(1);

  const [reader, setReader] = useState<KbArticle | null>(null);
  const [readLoading, setReadLoading] = useState(false);
  const [voted, setVoted] = useState<"up" | "down" | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<KbArticle | null>(null);
  const [form, setForm] = useState<EditorForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const state = useApi<Paginated<KbArticle>>(
    () =>
      api.get<Paginated<KbArticle>>("/api/knowledge", {
        search: search.trim() || undefined,
        category: category || undefined,
        published: canEdit && publishedFilter ? publishedFilter : undefined,
        page,
        size: 12,
      }),
    [search, category, publishedFilter, page, canEdit],
  );
  const articles = state.data?.items ?? [];
  const total = state.data?.total ?? 0;

  const openReader = async (article: KbArticle) => {
    setReader(article);
    setVoted(null);
    setReadLoading(true);
    try {
      const full = await api.get<KbArticle>(`/api/knowledge/${article.id}`);
      setReader(full);
    } catch (error) {
      toast.error(errorMessage(error, "Could not open the article"));
      setReader(null);
    } finally {
      setReadLoading(false);
    }
  };

  const vote = async (helpful: boolean) => {
    if (!reader) return;
    try {
      const updated = await api.post<{ helpful_count: number; not_helpful_count: number }>(
        `/api/knowledge/${reader.id}/vote`,
        { helpful },
      );
      setReader({ ...reader, ...updated });
      setVoted(helpful ? "up" : "down");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const openEditor = (article: KbArticle | null) => {
    setEditing(article);
    setFormError(null);
    setForm(
      article
        ? {
            title: article.title,
            category: article.category,
            body: article.body,
            tags: article.tags.join(", "),
            is_published: article.is_published,
          }
        : EMPTY_FORM,
    );
    setEditorOpen(true);
  };

  const save = async () => {
    if (form.title.trim().length < 3) {
      setFormError("Title must be at least 3 characters.");
      return;
    }
    if (form.body.trim().length < 10) {
      setFormError("Article body must be at least 10 characters.");
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = {
      title: form.title.trim(),
      category: form.category,
      body: form.body.trim(),
      tags: form.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      is_published: form.is_published,
    };
    try {
      if (editing) {
        await api.patch(`/api/knowledge/${editing.id}`, payload);
        toast.success("Article updated");
      } else {
        await api.post("/api/knowledge", payload);
        toast.success("Article created");
      }
      setEditorOpen(false);
      state.reload();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (article: KbArticle) => {
    if (!window.confirm(`Delete "${article.title}"? This cannot be undone.`)) return;
    try {
      await api.del(`/api/knowledge/${article.id}`);
      toast.success("Article deleted");
      state.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const togglePublish = async (article: KbArticle) => {
    try {
      await api.patch(`/api/knowledge/${article.id}`, { is_published: !article.is_published });
      toast.success(article.is_published ? "Unpublished" : "Published");
      state.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const resetPage = (fn: () => void) => {
    fn();
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        title="Knowledge base"
        subtitle="Runbooks, how-tos and troubleshooting guides for the whole team."
        actions={
          canEdit ? (
            <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => openEditor(null)}>
              <Plus size={15} /> New article
            </button>
          ) : null
        }
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[220px] flex-1">
          <label className="label" htmlFor="kb-search">
            Search
          </label>
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              id="kb-search"
              className="input pl-9"
              placeholder="Search titles and content…"
              value={search}
              onChange={(e) => resetPage(() => setSearch(e.target.value))}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="kb-category">
            Category
          </label>
          <select
            id="kb-category"
            className="input min-w-[170px]"
            value={category}
            onChange={(e) => resetPage(() => setCategory(e.target.value))}
          >
            <option value="">All categories</option>
            {KB_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        {canEdit ? (
          <div>
            <label className="label" htmlFor="kb-published">
              Visibility
            </label>
            <select
              id="kb-published"
              className="input min-w-[150px]"
              value={publishedFilter}
              onChange={(e) => resetPage(() => setPublishedFilter(e.target.value))}
            >
              <option value="">All articles</option>
              <option value="true">Published</option>
              <option value="false">Drafts</option>
            </select>
          </div>
        ) : null}
      </div>

      {state.loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="card space-y-3 p-4">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          ))}
        </div>
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} title="Couldn't load the knowledge base" />
      ) : articles.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No articles found"
          hint={
            search || category
              ? "Try a different search term or category."
              : canEdit
                ? "Write the first runbook or how-to article for your team."
                : "No articles have been published yet."
          }
          action={
            canEdit && !search && !category ? (
              <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => openEditor(null)}>
                <Plus size={15} /> New article
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {articles.map((article) => (
              <article key={article.id} className="card flex flex-col gap-3 p-4 transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void openReader(article)}
                    className="text-left font-display text-[15px] font-semibold leading-snug hover:text-accent"
                  >
                    {article.title}
                  </button>
                  {!article.is_published ? <Pill label="Draft" tone="amber" /> : null}
                </div>
                <p className="line-clamp-2 text-[13px] leading-relaxed text-muted">
                  {article.body.replace(/\s+/g, " ").slice(0, 160)}
                  {article.body.length > 160 ? "…" : ""}
                </p>
                <div className="mt-auto flex flex-wrap items-center gap-2">
                  <Pill label={article.category} tone="blue" />
                  {article.tags.slice(0, 2).map((tag) => (
                    <span key={tag} className="text-[11px] text-muted">
                      #{tag}
                    </span>
                  ))}
                </div>
                <div className="flex items-center justify-between border-t border-line pt-3 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <Eye size={12} /> {article.view_count}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp size={12} /> {article.helpful_count}
                    </span>
                  </span>
                  <span title={formatDate(article.updated_at)}>{timeAgo(article.updated_at)}</span>
                </div>
                {canEdit ? (
                  <div className="flex items-center gap-1.5 border-t border-line pt-3">
                    <button
                      type="button"
                      className="btn-ghost px-2 py-1 text-[12px]"
                      onClick={() => openEditor(article)}
                    >
                      <Pencil size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2 py-1 text-[12px]"
                      onClick={() => void togglePublish(article)}
                    >
                      {article.is_published ? "Unpublish" : "Publish"}
                    </button>
                    {canDelete ? (
                      <button
                        type="button"
                        className="btn-ghost ml-auto px-2 py-1 text-[12px] text-red-500 hover:text-red-600"
                        onClick={() => void remove(article)}
                        aria-label={`Delete ${article.title}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
          <Pagination page={page} size={12} total={total} onPage={setPage} />
        </>
      )}

      {/* Reader */}
      <Modal open={reader !== null} onClose={() => setReader(null)} title={reader?.title ?? "Article"} width="max-w-2xl">
        {readLoading || !reader ? (
          <div className="space-y-3">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
              <Pill label={reader.category} tone="blue" />
              {reader.author?.full_name ? <span>By {reader.author.full_name}</span> : null}
              <span>· Updated {formatDate(reader.updated_at)}</span>
              <span>· {reader.view_count} views</span>
              {!reader.is_published ? <Pill label="Draft" tone="amber" /> : null}
            </div>
            <div className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink">{reader.body}</div>
            {reader.tags.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {reader.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-muted/10 px-2 py-0.5 text-[11px] text-muted">
                    #{tag}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <span className="text-[13px] text-muted">Was this article helpful?</span>
              <button
                type="button"
                className="btn-ghost px-2.5 py-1.5 text-[12px]"
                disabled={voted !== null}
                onClick={() => void vote(true)}
              >
                <ThumbsUp size={13} /> Yes ({reader.helpful_count})
              </button>
              <button
                type="button"
                className="btn-ghost px-2.5 py-1.5 text-[12px]"
                disabled={voted !== null}
                onClick={() => void vote(false)}
              >
                <ThumbsDown size={13} /> No ({reader.not_helpful_count})
              </button>
              {voted ? <span className="text-[12px] text-emerald-500">Thanks for the feedback.</span> : null}
            </div>
          </div>
        )}
      </Modal>

      {/* Editor */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? "Edit article" : "New article"}
        width="max-w-2xl"
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={() => setEditorOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn" disabled={saving} onClick={() => void save()}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create article"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {formError ? (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-500" role="alert">
              {formError}
            </p>
          ) : null}
          <div>
            <label className="label" htmlFor="kb-title">
              Title
            </label>
            <input
              id="kb-title"
              className="input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="kb-form-category">
                Category
              </label>
              <select
                id="kb-form-category"
                className="input"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {KB_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="kb-tags">
                Tags (comma separated)
              </label>
              <input
                id="kb-tags"
                className="input"
                placeholder="vpn, onboarding, printer"
                value={form.tags}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="kb-body">
              Content
            </label>
            <textarea
              id="kb-body"
              className="input min-h-[220px] resize-y font-mono text-[13px]"
              placeholder="Step-by-step instructions, symptoms, root cause, resolution…"
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={form.is_published}
              onChange={(e) => setForm({ ...form, is_published: e.target.checked })}
            />
            Publish — visible to all employees
          </label>
        </div>
      </Modal>
    </div>
  );
}
