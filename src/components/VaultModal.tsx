import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Download,
  ExternalLink,
  FileText,
  FolderArchive,
  Image as ImageIcon,
  MessageSquare,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { Channel, FileItem, Message, SourceTag, StorageBackend, User } from "../lib/api";
import { SOURCE_META, api, formatBytes, formatFullDateTime } from "../lib/api";
import { MODAL_BACKDROP, MODAL_CARD } from "../lib/motion";

interface VaultModalProps {
  mode: "vault" | "search";
  channels: Channel[];
  currentUser: User;
  storageBackend: StorageBackend;
  maxUploadBytes: number;
  onClose: () => void;
  onJumpToChannel: (channelId: string) => void;
  onPreviewFile: (file: FileItem) => void;
  onDeleteFile: (fileId: string) => Promise<void>;
}

export const VaultModal: React.FC<VaultModalProps> = ({
  mode,
  channels,
  currentUser,
  storageBackend,
  maxUploadBytes,
  onClose,
  onJumpToChannel,
  onPreviewFile,
  onDeleteFile,
}) => {
  const [query, setQuery] = useState("");
  const [channelId, setChannelId] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "pdf" | "image" | "doc">("all");
  const [sourceFilter, setSourceFilter] = useState<"" | SourceTag>("");
  const [files, setFiles] = useState<FileItem[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        if (mode === "vault") {
          const qs = new URLSearchParams();
          if (channelId) qs.set("channelId", channelId);
          if (query.trim()) qs.set("q", query.trim());
          if (typeFilter !== "all") qs.set("type", typeFilter);
          const res = await api<{ files: FileItem[] }>(`/api/files?${qs.toString()}`);
          if (active) setFiles(res.files);
        } else {
          if (!query.trim() && !sourceFilter) {
            if (active) {
              setMessages([]);
              setFiles([]);
            }
            return;
          }
          const qs = new URLSearchParams();
          if (query.trim()) qs.set("q", query.trim());
          if (channelId) qs.set("channelId", channelId);
          if (sourceFilter) qs.set("source", sourceFilter);
          const res = await api<{ messages: Message[]; files: FileItem[] }>(
            `/api/search?${qs.toString()}`
          );
          if (active) {
            setMessages(res.messages);
            setFiles(res.files);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [mode, query, channelId, typeFilter, sourceFilter]);

  return (
    <motion.div
      {...MODAL_BACKDROP}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <motion.div
        {...MODAL_CARD}
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] shadow-2xl sm:max-h-[85dvh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-panel)]/90 px-5 py-4 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              {mode === "vault" ? (
                <FolderArchive className="h-5 w-5" />
              ) : (
                <Search className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {mode === "vault" ? "Central File & PDF Vault" : "Global Workspace Search"}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                {mode === "vault"
                  ? `All project PDFs, images, videos & docs · ${
                      storageBackend === "telegram"
                        ? "Private Telegram Channel"
                        : storageBackend === "r2"
                          ? "Cloudflare R2"
                          : "Cloudflare D1"
                    } (max ${Math.round(maxUploadBytes / (1024 * 1024))} MB)`
                  : "Search messages, pinned decisions, files & source tags across all projects"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filters */}
        <div className="space-y-2.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === "vault"
                  ? "Search by filename (e.g. invoice, contract, spec.pdf)..."
                  : "Search any word, decision, or PDF filename..."
              }
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel)] py-2 pl-9 pr-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none"
            >
              <option value="">All Projects / Chats</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            {mode === "vault" ? (
              <div className="flex gap-1">
                {(["all", "pdf", "image", "doc"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTypeFilter(t)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize transition ${
                      typeFilter === t
                        ? "bg-[var(--accent)] text-white"
                        : "border border-[var(--border-color)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            ) : (
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as "" | SourceTag)}
                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none"
              >
                <option value="">All Sources</option>
                <option value="boss_hub">Boss Hub</option>
                <option value="messenger">Captured: Messenger</option>
                <option value="telegram">Captured: Telegram</option>
                <option value="whatsapp">Captured: WhatsApp</option>
              </select>
            )}
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading && (
            <p className="text-center text-xs text-[var(--text-muted)]">Searching...</p>
          )}

          {mode === "search" && !query.trim() && !sourceFilter && !loading && (
            <div className="py-12 text-center text-sm text-[var(--text-muted)]">
              Type a keyword or pick a source app (Messenger / Telegram / WhatsApp) to find anything fast.
            </div>
          )}

          {/* Messages section in global search */}
          {mode === "search" && messages.length > 0 && (
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <MessageSquare className="h-3.5 w-3.5" /> Messages ({messages.length})
              </h3>
              {messages.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    onJumpToChannel(m.channel_id);
                    onClose();
                  }}
                  className="block w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3 text-left transition hover:border-[var(--accent)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {m.author_name}
                      </span>
                      <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                        #{m.channel_name}
                      </span>
                      {m.is_pinned && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                          Pinned
                        </span>
                      )}
                      {m.source_tag !== "boss_hub" && (
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${SOURCE_META[m.source_tag].badgeClass}`}
                        >
                          {SOURCE_META[m.source_tag].label}
                        </span>
                      )}
                    </div>
                    <span className="text-[var(--text-muted)]">
                      {formatFullDateTime(m.created_at)}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-[var(--text-primary)]">
                    {m.body}
                  </p>
                </button>
              ))}
            </div>
          )}

          {/* Files list */}
          {files.length > 0 && (
            <div className="space-y-2">
              {mode === "search" && (
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <FileText className="h-3.5 w-3.5" /> Files ({files.length})
                </h3>
              )}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {files.map((f) => {
                  const isImg = f.mime_type.startsWith("image/");
                  const isPdf = f.mime_type === "application/pdf";
                  const canDelete =
                    f.user_id === currentUser.id || currentUser.role === "admin";
                  return (
                    <div
                      key={f.id}
                      className="flex items-center gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3 transition hover:border-[var(--accent)]/60"
                    >
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          isPdf
                            ? "bg-red-500/12 text-red-500"
                            : isImg
                              ? "bg-sky-500/12 text-sky-500"
                              : "bg-violet-500/12 text-violet-500"
                        }`}
                      >
                        {isImg ? (
                          <ImageIcon className="h-5 w-5" />
                        ) : (
                          <FileText className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <button
                          onClick={() => onPreviewFile(f)}
                          className="block w-full truncate text-left text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent)]"
                        >
                          {f.filename}
                        </button>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                          <span>{formatBytes(f.size_bytes)}</span>
                          <span>·</span>
                          <span>{f.channel_name || "Project"}</span>
                          <span>·</span>
                          <span>{formatFullDateTime(f.created_at)}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          onClick={() => onPreviewFile(f)}
                          title="Preview"
                          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                        <a
                          href={`/api/files/${f.id}/content?download=1`}
                          title="Download"
                          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                        {canDelete && (
                          <button
                            onClick={() => onDeleteFile(f.id)}
                            title="Delete"
                            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-red-500/12 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!loading &&
            mode === "vault" &&
            files.length === 0 && (
              <div className="py-12 text-center text-sm text-[var(--text-muted)]">
                No files uploaded yet. Drop PDFs, images, or documents inside any project chat!
              </div>
            )}

          {!loading &&
            mode === "search" &&
            (query.trim() || sourceFilter) &&
            messages.length === 0 &&
            files.length === 0 && (
              <div className="py-12 text-center text-sm text-[var(--text-muted)]">
                Nothing matched your search.
              </div>
            )}
        </div>
      </motion.div>
    </motion.div>
  );
};

interface FilePreviewModalProps {
  file: FileItem;
  onClose: () => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({ file, onClose }) => {
  const isImg = file.mime_type.startsWith("image/");
  const isVideo = file.mime_type.startsWith("video/");
  const isAudio = file.mime_type.startsWith("audio/");
  const isPdf = file.mime_type === "application/pdf";
  const url = `/api/files/${file.id}/content`;

  return (
    <motion.div
      {...MODAL_BACKDROP}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <motion.div
        {...MODAL_CARD}
        className="flex h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] shadow-2xl sm:h-[88dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--border-color)] bg-[var(--bg-panel)]/90 px-4 py-3 backdrop-blur-md">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-[var(--text-primary)]">
              {file.filename}
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              {formatBytes(file.size_bytes)} · Uploaded by {file.uploader_name || "Member"} ·{" "}
              {formatFullDateTime(file.created_at)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={`${url}?download=1`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
            >
              <Download className="h-3.5 w-3.5" /> Download
            </a>
            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-[var(--bg-subtle)] p-4">
          {isImg ? (
            <img
              src={url}
              alt={file.filename}
              className="max-h-full max-w-full rounded-lg object-contain shadow-lg"
            />
          ) : isVideo ? (
            <video
              src={url}
              controls
              autoPlay
              className="max-h-full max-w-full rounded-lg bg-black shadow-lg"
            />
          ) : isAudio ? (
            <div className="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-panel)] p-6 text-center shadow-lg">
              <p className="mb-3 truncate text-sm font-semibold text-[var(--text-primary)]">
                {file.filename}
              </p>
              <audio src={url} controls autoPlay className="w-full" />
            </div>
          ) : isPdf ? (
            <iframe src={url} title={file.filename} className="h-full w-full rounded-lg border border-[var(--border-color)] bg-white" />
          ) : (
            <div className="text-center">
              <FileText className="mx-auto h-12 w-12 text-[var(--text-muted)]" />
              <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
                Inline preview isn&apos;t available for this file type.
              </p>
              <a
                href={`${url}?download=1`}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--accent-hover)]"
              >
                <Download className="h-4 w-4" /> Download {file.filename}
              </a>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
