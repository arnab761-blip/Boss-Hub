export type SourceTag = "boss_hub" | "messenger" | "telegram" | "whatsapp";
export type UserRole = "admin" | "member";

export interface AuthStatus {
  googleConfigured: boolean;
  devLoginEnabled: boolean;
  workspaceName: string;
  allowPublicSignup: boolean;
  callbackUrl: string;
  r2Enabled: boolean;
}

export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  role: UserRole;
  status: "active" | "disabled";
  last_seen_at: string;
  created_at: string;
}

export type StorageBackend = "r2" | "telegram" | "d1";

export interface WorkspaceInfo {
  name: string;
  allowPublicSignup: boolean;
  r2Enabled: boolean;
  telegramEnabled?: boolean;
  storageBackend?: StorageBackend;
  maxUploadBytes: number;
}

export interface Channel {
  id: string;
  slug: string;
  name: string;
  description: string;
  kind: "channel" | "dm";
  color: string;
  is_archived: number;
  created_by: string | null;
  created_at: string;
  file_count: number;
  pinned_count: number;
  open_task_count: number;
  last_message_body: string | null;
  last_message_at: string | null;
  last_message_author: string | null;
  unread_count: number;
}

export interface FileItem {
  id: string;
  channel_id: string;
  channel_name?: string;
  message_id: string | null;
  user_id: string;
  uploader_name?: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  storage_backend: StorageBackend;
  storage_key: string;
  source_tag: SourceTag;
  created_at: string;
}

export interface ReactionGroup {
  emoji: string;
  count: number;
  user_ids: string[];
}

export interface Message {
  id: string;
  channel_id: string;
  channel_name?: string;
  user_id: string;
  author_name: string;
  author_email: string;
  author_avatar: string | null;
  body: string;
  reply_to_id: string | null;
  reply_preview: { id: string; author_name: string; body: string } | null;
  source_tag: SourceTag;
  is_pinned: boolean;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  reactions: ReactionGroup[];
  files: FileItem[];
  // Local-only optimistic UI state for 0ms instant messaging & Aura upload progress
  _localStatus?: "sending" | "uploading" | "syncing" | "failed";
  _uploadProgress?: number;
  _uploadFileName?: string;
  _uploadFileSize?: number;
  _uploadMimeType?: string;
}

export interface TaskItem {
  id: string;
  channel_id: string;
  title: string;
  status: "todo" | "in_progress" | "done";
  assignee_id: string | null;
  assignee_name: string | null;
  due_date: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AllowedEmail {
  email: string;
  role: UserRole;
  display_name: string | null;
  added_by: string | null;
  created_at: string;
}

export interface SessionItem {
  id: string;
  user_agent: string;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface OnlineUser {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function uploadWithProgress<T>(
  url: string,
  formData: FormData,
  onProgress: (percent: number, phase: "uploading" | "syncing") => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const rawPct = Math.round((event.loaded / event.total) * 100);
        if (rawPct >= 100) {
          onProgress(100, "syncing");
        } else {
          onProgress(rawPct, "uploading");
        }
      }
    };

    xhr.upload.onload = () => {
      onProgress(100, "syncing");
    };

    xhr.onload = () => {
      let data: unknown = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as T);
      } else {
        reject(
          new Error(
            (data as { error?: string }).error || `Upload failed (${xhr.status})`
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error while uploading file. Please try again."));
    };

    xhr.send(formData);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function parseSqlUtc(sqlDate: string | null | undefined): Date {
  if (!sqlDate) return new Date();
  if (sqlDate.includes("T")) return new Date(sqlDate);
  return new Date(`${sqlDate.replace(" ", "T")}Z`);
}

export function formatShortTime(sqlDate: string | null | undefined): string {
  if (!sqlDate) return "";
  const d = parseSqlUtc(sqlDate);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  const diffDays = Math.floor((now.getTime() - d.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays < 7) {
    return d.toLocaleDateString([], { weekday: "short" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatFullDateTime(sqlDate: string): string {
  return parseSqlUtc(sqlDate).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const SOURCE_META: Record<
  SourceTag,
  { label: string; short: string; badgeClass: string }
> = {
  boss_hub: {
    label: "Boss Hub",
    short: "Hub",
    badgeClass: "bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/20",
  },
  messenger: {
    label: "Messenger",
    short: "MSG",
    badgeClass: "bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/20",
  },
  telegram: {
    label: "Telegram",
    short: "TG",
    badgeClass: "bg-cyan-500/12 text-cyan-600 dark:text-cyan-400 border-cyan-500/20",
  },
  whatsapp: {
    label: "WhatsApp",
    short: "WA",
    badgeClass: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  },
};

export const CHANNEL_COLORS = [
  "#0084FF",
  "#7C3AED",
  "#10B981",
  "#F59E0B",
  "#EC4899",
  "#EF4444",
  "#06B6D4",
  "#6366F1",
];

export const QUICK_REACTIONS = ["👍", "❤️", "🔥", "😂", "✅", "📌"];
