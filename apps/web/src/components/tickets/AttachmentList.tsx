import { useRef, useState } from "react";
import type { TicketAttachment } from "@pulsedesk/shared/types";
import { ALLOWED_ATTACHMENT_MIME_TYPES, MAX_ATTACHMENT_BYTES } from "@pulsedesk/shared/constants";
import { api, errorMessage } from "../../services/api";
import { useToast } from "../../context/ToastContext";
import { formatBytes, timeAgo } from "../../utils/format";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { Download, FileText, Loader2, Paperclip, Trash2, Upload } from "lucide-react";

interface AttachmentListProps {
  ticketId: string;
  attachments: TicketAttachment[];
  loading: boolean;
  canUpload: boolean;
  onChanged: () => void;
}

function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma === -1 ? result : result.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error("Could not read the selected file"));
    reader.readAsDataURL(file);
  });
}

export function AttachmentList({ ticketId, attachments, loading, canUpload, onChanged }: AttachmentListProps) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<TicketAttachment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!(ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(file.type)) {
      toast.error("File type not allowed — use PDF, PNG, JPEG, TXT or DOCX.");
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast.error("File exceeds the 10 MB limit.");
      return;
    }
    setUploading(true);
    try {
      const content = await readFileBase64(file);
      await api.post(`/api/tickets/${ticketId}/attachments`, {
        file_name: file.name,
        mime_type: file.type,
        content_base64: content,
        size_bytes: file.size,
      });
      toast.success(`${file.name} uploaded`);
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const download = async (attachment: TicketAttachment) => {
    try {
      const res = await api.get<{ url: string; expires_in: number }>(
        `/api/tickets/${ticketId}/attachments/${attachment.id}/url`,
      );
      window.open(res.url, "_blank", "noopener");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.del(`/api/tickets/${ticketId}/attachments/${pendingDelete.id}`);
      toast.success("Attachment removed");
      setPendingDelete(null);
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="card p-4" aria-label="Attachments">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="caps">Attachments</h2>
        {canUpload ? (
          <>
            <input
              ref={inputRef}
              type="file"
              className="hidden"
              accept={ALLOWED_ATTACHMENT_MIME_TYPES.join(",")}
              onChange={(e) => void handleFile(e.target.files?.[0])}
              aria-label="Upload attachment"
            />
            <button type="button" className="btn-ghost px-2.5 py-1.5 text-[12px]" disabled={uploading} onClick={() => inputRef.current?.click()}>
              <span className="inline-flex items-center gap-1.5">
                {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                {uploading ? "Uploading…" : "Upload"}
              </span>
            </button>
          </>
        ) : null}
      </div>

      {loading ? (
        <p className="text-[13px] text-muted">Loading attachments…</p>
      ) : attachments.length === 0 ? (
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-line px-4 py-5 text-[13px] text-muted">
          <Paperclip size={15} />
          No attachments yet — screenshots and log files help us resolve faster.
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="flex items-center gap-3 py-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted/10 text-muted">
                <FileText size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium">{attachment.file_name}</p>
                <p className="text-[11px] text-muted">
                  {formatBytes(attachment.size_bytes)} · {timeAgo(attachment.created_at)} · {attachment.mime_type}
                </p>
              </div>
              <button
                type="button"
                className="rounded-md p-1.5 text-muted transition-colors hover:bg-bg hover:text-accent"
                onClick={() => void download(attachment)}
                aria-label={`Download ${attachment.file_name}`}
                title="Download (opens a short-lived signed link)"
              >
                <Download size={15} />
              </button>
              <button
                type="button"
                className="rounded-md p-1.5 text-muted transition-colors hover:bg-bg hover:text-red-500"
                onClick={() => setPendingDelete(attachment)}
                aria-label={`Delete ${attachment.file_name}`}
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete attachment?"
        message={`"${pendingDelete?.file_name}" will be permanently removed from this ticket. This cannot be undone.`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </section>
  );
}
