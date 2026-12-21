import type { ChatRoomDO } from "./durable-object";

export interface AppEnv {
  DB: D1Database;
  CHAT_ROOM: DurableObjectNamespace<ChatRoomDO>;
  FILES?: R2Bucket;
  ASSETS: Fetcher;
  WORKSPACE_NAME: string;
  ADMIN_EMAILS: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  ENABLE_DEV_LOGIN?: string;
}

export type StorageBackend = "r2" | "telegram" | "d1";

export type SourceTag = "boss_hub" | "messenger" | "telegram" | "whatsapp";
export type UserRole = "admin" | "member";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  role: UserRole;
  status: "active" | "disabled";
  last_seen_at: string;
  created_at: string;
}

export interface SessionContext {
  user: AuthUser;
  tokenHash: string;
}

export interface FileRecord {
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

export interface MessageDTO {
  id: string;
  channel_id: string;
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
  files: FileRecord[];
}

export const ALLOWED_SOURCES = new Set<SourceTag>([
  "boss_hub",
  "messenger",
  "telegram",
  "whatsapp",
]);

export function jsonResponse(data: unknown, status = 200, headers?: HeadersInit): Response {
  const resHeaders = new Headers(headers);
  resHeaders.set("Content-Type", "application/json; charset=utf-8");
  resHeaders.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(data), { status, headers: resHeaders });
}

export function errorResponse(message: string, status = 400, extra?: Record<string, unknown>): Response {
  return jsonResponse({ error: message, ...extra }, status);
}

export function logJson(level: "info" | "warn" | "error", event: string, data?: Record<string, unknown>) {
  const payload = JSON.stringify({
    level,
    event,
    ts: new Date().toISOString(),
    ...data,
  });
  if (level === "error") console.error(payload);
  else if (level === "warn") console.warn(payload);
  else console.log(payload);
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function sanitizeSource(value: unknown): SourceTag {
  if (typeof value === "string" && ALLOWED_SOURCES.has(value as SourceTag)) {
    return value as SourceTag;
  }
  return "boss_hub";
}

export function nowSql(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}
