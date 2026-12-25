import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  Circle,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Pin,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { Channel, FileItem, Message, OnlineUser, TaskItem, User } from "../lib/api";
import { SOURCE_META, formatBytes, formatFullDateTime } from "../lib/api";
import { TAB_CONTENT } from "../lib/motion";
import type { ChatInterfaceStyle } from "../lib/appearance";
import { Avatar } from "./Avatar";

export type RightTab = "files" | "pinned" | "tasks" | "members";

interface RightPanelProps {
  channel: Channel | null;
  activeTab: RightTab;
  files: FileItem[];
  pinned: Message[];
  tasks: TaskItem[];
  members: User[];
  onlineUsers: OnlineUser[];
  currentUser: User;
  interfaceStyle?: ChatInterfaceStyle;
  onChangeTab: (tab: RightTab) => void;
  onClose: () => void;
  onPreviewFile: (file: FileItem) => void;
  onDeleteFile: (fileId: string) => void;
  onUnpinMessage: (messageId: string) => void;
  onCreateTask: (title: string, assigneeId: string | null) => Promise<void>;
  onUpdateTaskStatus: (taskId: string, status: TaskItem["status"]) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onOpenSettings: () => void;
}

export const RightPanel: React.FC<RightPanelProps> = ({
  channel,
  activeTab,
  files,
  pinned,
  tasks,
  members,
  onlineUsers,
  currentUser,
  interfaceStyle = "messenger",
  onChangeTab,
  onClose,
  onPreviewFile,
  onDeleteFile,
  onUnpinMessage,
  onCreateTask,
  onUpdateTaskStatus,
  onDeleteTask,
  onOpenSettings,
}) => {
  const [fileQuery, setFileQuery] = useState("");
  const [fileType, setFileType] = useState<"all" | "pdf" | "image" | "doc">("all");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskAssignee, setTaskAssignee] = useState<string>("");
  const [addingTask, setAddingTask] = useState(false);

  const onlineIds = useMemo(
    () => new Set(onlineUsers.map((o) => o.userId)),
    [onlineUsers]
  );

  const filteredFiles = useMemo(() => {
    const q = fileQuery.trim().toLowerCase();
    return files.filter((f) => {
      if (q && !f.filename.toLowerCase().includes(q)) return false;
      if (fileType === "pdf") return f.mime_type === "application/pdf";
      if (fileType === "image") return f.mime_type.startsWith("image/");
      if (fileType === "doc")
        return f.mime_type !== "application/pdf" && !f.mime_type.startsWith("image/");
      return true;
    });
  }, [files, fileQuery, fileType]);

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim() || addingTask) return;
    setAddingTask(true);
    try {
      await onCreateTask(taskTitle.trim(), taskAssignee || null);
      setTaskTitle("");
    } finally {
      setAddingTask(false);
    }
  }

  const isMessenger = interfaceStyle === "messenger";
  const isDiscord = interfaceStyle === "discord";
  const isWhatsApp = interfaceStyle === "whatsapp";

  return (
    <aside
      className={
        isMessenger
          ? "aura-glass flex h-full w-full flex-col border-l border-[var(--border-color)] transition-colors duration-300 lg:w-[320px] lg:shrink-0 lg:overflow-hidden lg:rounded-3xl lg:border"
          : isDiscord
            ? "flex h-full w-full flex-col border-l border-black/10 bg-[#f2f3f5] transition-colors duration-300 dark:border-white/5 dark:bg-[#2b2d31] lg:w-[300px] lg:shrink-0"
            : isWhatsApp
              ? "flex h-full w-full flex-col border-l border-slate-200 bg-white transition-colors duration-300 dark:border-[#222e35] dark:bg-[#111b21] lg:w-[320px] lg:shrink-0"
              : "flex h-full w-full flex-col border-l border-slate-200/80 bg-white transition-colors duration-300 dark:border-zinc-800 dark:bg-[#0f1722] lg:w-[320px] lg:shrink-0"
      }
    >
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border-color)] bg-white/30 px-4 pb-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] backdrop-blur-md dark:bg-slate-900/30">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold text-[var(--text-primary)]">
            {channel?.name || "Project Info"}
          </h2>
          <p className="truncate text-[11px] text-[var(--text-muted)]">
            Vault, pins, tasks &amp; members
          </p>
        </div>
        <button
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition-all duration-200 hover:scale-105 hover:bg-[var(--bg-hover)] active:scale-95"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 border-b border-[var(--border-color)] px-1.5 py-1.5 text-[11px] font-semibold">
        {[
          { id: "files" as const, label: "Files", count: files.length, icon: Paperclip },
          { id: "pinned" as const, label: "Pins", count: pinned.length, icon: Pin },
          { id: "tasks" as const, label: "Tasks", count: tasks.filter((t) => t.status !== "done").length, icon: CheckCircle2 },
          { id: "members" as const, label: "Team", count: members.length, icon: Users },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onChangeTab(tab.id)}
              className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 transition-all duration-200 ${
                active
                  ? "scale-110 bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--text-secondary)] hover:scale-105 hover:bg-[var(--bg-hover)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>
                {tab.label}
                {tab.count > 0 ? ` (${tab.count})` : ""}
              </span>
            </button>
          );
        })}
      </div>

      {/* Content with smooth tab transition */}
      <div className="flex-1 overflow-y-auto p-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <AnimatePresence mode="wait">
          <motion.div key={activeTab} {...TAB_CONTENT}>
        {activeTab === "files" && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={fileQuery}
                onChange={(e) => setFileQuery(e.target.value)}
                placeholder="Search PDFs & files..."
                className="w-full rounded-lg bg-[var(--bg-subtle)] py-2 pl-8 pr-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:ring-2 focus:ring-[var(--accent)]/40 sm:py-1.5 sm:text-xs"
              />
            </div>

            <div className="flex gap-1">
              {(["all", "pdf", "image", "doc"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setFileType(t)}
                  className={`flex-1 rounded-md py-1 text-[11px] font-medium capitalize transition ${
                    fileType === t
                      ? "bg-[var(--accent)] text-white"
                      : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {filteredFiles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-color)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                No files in this channel yet. Attach PDFs or images from the chat bar!
              </div>
            ) : (
              <div className="space-y-2">
                {filteredFiles.map((f) => {
                  const isImg = f.mime_type.startsWith("image/");
                  const isPdf = f.mime_type === "application/pdf";
                  const canDelete =
                    f.user_id === currentUser.id || currentUser.role === "admin";
                  return (
                    <div
                      key={f.id}
                      className="group rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-2.5 transition hover:border-[var(--accent)]/50"
                    >
                      <div className="flex items-start gap-2.5">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                            isPdf
                              ? "bg-red-500/12 text-red-500"
                              : isImg
                                ? "bg-sky-500/12 text-sky-500"
                                : "bg-violet-500/12 text-violet-500"
                          }`}
                        >
                          {isImg ? (
                            <ImageIcon className="h-4 w-4" />
                          ) : (
                            <FileText className="h-4 w-4" />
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
                            <span>{f.uploader_name || "Member"}</span>
                            {f.source_tag !== "boss_hub" && (
                              <span
                                className={`rounded border px-1 py-0 text-[9px] font-medium ${SOURCE_META[f.source_tag].badgeClass}`}
                              >
                                {SOURCE_META[f.source_tag].short}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between border-t border-[var(--border-color)]/60 pt-1.5 text-[10px] text-[var(--text-muted)]">
                        <span>{formatFullDateTime(f.created_at)}</span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => onPreviewFile(f)}
                            title="Preview"
                            className="rounded p-1 hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </button>
                          <a
                            href={`/api/files/${f.id}/content?download=1`}
                            title="Download"
                            className="rounded p-1 hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
                          >
                            <Download className="h-3 w-3" />
                          </a>
                          {canDelete && (
                            <button
                              onClick={() => onDeleteFile(f.id)}
                              title="Delete"
                              className="rounded p-1 hover:bg-red-500/12 hover:text-red-500"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "pinned" && (
          <div className="space-y-2.5">
            {pinned.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-color)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                No pinned decisions yet. Hover any message and click the pin icon to keep key decisions here.
              </div>
            ) : (
              pinned.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-amber-500/25 bg-amber-500/8 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {m.author_name}
                    </span>
                    <button
                      onClick={() => onUnpinMessage(m.id)}
                      title="Unpin"
                      className="rounded p-0.5 text-[var(--text-muted)] hover:text-red-500"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-[var(--text-primary)]">
                    {m.body || "(File attachment)"}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                    <span>{formatFullDateTime(m.created_at)}</span>
                    {m.source_tag !== "boss_hub" && (
                      <span
                        className={`rounded border px-1.5 py-0.2 font-medium ${SOURCE_META[m.source_tag].badgeClass}`}
                      >
                        {SOURCE_META[m.source_tag].label}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === "tasks" && (
          <div className="space-y-3">
            <form onSubmit={handleAddTask} className="space-y-2 rounded-xl bg-[var(--bg-subtle)] p-2.5">
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Add action item or decision..."
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-panel)] px-2.5 py-2 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:py-1.5 sm:text-xs"
              />
              <div className="flex items-center gap-2">
                <select
                  value={taskAssignee}
                  onChange={(e) => setTaskAssignee(e.target.value)}
                  className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-panel)] px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none"
                >
                  <option value="">Unassigned</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!taskTitle.trim() || addingTask}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" /> Add
                </button>
              </div>
            </form>

            {tasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-color)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                No tasks in this project yet.
              </div>
            ) : (
              <div className="space-y-2">
                {tasks.map((t) => {
                  const nextStatus: TaskItem["status"] =
                    t.status === "todo"
                      ? "in_progress"
                      : t.status === "in_progress"
                        ? "done"
                        : "todo";
                  return (
                    <div
                      key={t.id}
                      className="flex items-start gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-2.5"
                    >
                      <button
                        onClick={() => onUpdateTaskStatus(t.id, nextStatus)}
                        title={`Mark as ${nextStatus.replace("_", " ")}`}
                        className="mt-0.5 shrink-0 text-[var(--text-secondary)] hover:text-[var(--accent)]"
                      >
                        {t.status === "done" ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        ) : t.status === "in_progress" ? (
                          <Clock className="h-4 w-4 text-amber-500" />
                        ) : (
                          <Circle className="h-4 w-4" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs font-medium leading-snug ${
                            t.status === "done"
                              ? "text-[var(--text-muted)] line-through"
                              : "text-[var(--text-primary)]"
                          }`}
                        >
                          {t.title}
                        </p>
                        <div className="mt-1 flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
                          <span className="capitalize">{t.status.replace("_", " ")}</span>
                          {t.assignee_name && <span>· {t.assignee_name}</span>}
                        </div>
                      </div>
                      <button
                        onClick={() => onDeleteTask(t.id)}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-red-500/12 hover:text-red-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "members" && (
          <div className="space-y-3">
            <div className="space-y-2">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center gap-2.5 rounded-xl bg-[var(--bg-subtle)] p-2.5"
                >
                  <Avatar
                    name={m.name}
                    src={m.avatar_url}
                    size="sm"
                    online={onlineIds.has(m.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {m.name} {m.id === currentUser.id ? "(You)" : ""}
                    </p>
                    <p className="truncate text-[10px] text-[var(--text-muted)]">
                      {m.email}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      m.role === "admin"
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "bg-zinc-500/12 text-[var(--text-secondary)]"
                    }`}
                  >
                    {m.role}
                  </span>
                </div>
              ))}
            </div>

            {currentUser.role === "admin" && (
              <button
                onClick={onOpenSettings}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--accent)]/50 py-2 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent-soft)]"
              >
                <Plus className="h-3.5 w-3.5" /> Invite Team Member
              </button>
            )}
          </div>
        )}
          </motion.div>
        </AnimatePresence>
      </div>
    </aside>
  );
};
