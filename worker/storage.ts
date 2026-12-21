import type { AppEnv, FileRecord, StorageBackend } from "./types";

const D1_CHUNK_CHARS = 600_000; // ~450 KB raw per row (safe under D1's 1 MB row limit)
export const MAX_UPLOAD_BYTES_R2 = 25 * 1024 * 1024; // 25 MB on R2
export const MAX_UPLOAD_BYTES_TELEGRAM = 19 * 1024 * 1024; // 19 MB (safe under Telegram Bot API 20 MB getFile download limit)
export const MAX_UPLOAD_BYTES_D1 = 8 * 1024 * 1024; // 8 MB when using D1 blob fallback

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isTelegramStorageConfigured(env: AppEnv): boolean {
  return Boolean(env.TELEGRAM_BOT_TOKEN?.trim() && env.TELEGRAM_CHAT_ID?.trim());
}

export function getActiveStorageBackend(env: AppEnv): StorageBackend {
  if (env.FILES) return "r2";
  if (isTelegramStorageConfigured(env)) return "telegram";
  return "d1";
}

export function getMaxUploadBytes(env: AppEnv): number {
  const backend = getActiveStorageBackend(env);
  if (backend === "r2") return MAX_UPLOAD_BYTES_R2;
  if (backend === "telegram") return MAX_UPLOAD_BYTES_TELEGRAM;
  return MAX_UPLOAD_BYTES_D1;
}

function parseTelegramKey(storageKey: string): { messageId: number | null; fileId: string } | null {
  if (!storageKey.startsWith("tg:")) return null;
  const parts = storageKey.split(":");
  if (parts.length < 3) return null;
  const messageId = Number(parts[1]);
  const fileId = parts.slice(2).join(":");
  if (!fileId) return null;
  return { messageId: Number.isFinite(messageId) ? messageId : null, fileId };
}

interface TelegramSendResponse {
  ok: boolean;
  description?: string;
  result?: {
    message_id: number;
    document?: { file_id: string };
    video?: { file_id: string };
    audio?: { file_id: string };
    animation?: { file_id: string };
    photo?: Array<{ file_id: string }>;
  };
}

interface TelegramGetFileResponse {
  ok: boolean;
  description?: string;
  result?: {
    file_path?: string;
  };
}

async function uploadToTelegram(
  env: AppEnv,
  bytes: Uint8Array,
  filename: string,
  mimeType: string,
  caption?: string
): Promise<string> {
  const token = env.TELEGRAM_BOT_TOKEN!.trim();
  const chatId = env.TELEGRAM_CHAT_ID!.trim();

  const form = new FormData();
  form.append("chat_id", chatId);
  const blobBytes = new Uint8Array(bytes);
  form.append("document", new Blob([blobBytes], { type: mimeType || "application/octet-stream" }), filename);
  if (caption) {
    form.append("caption", caption.slice(0, 950));
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, {
    method: "POST",
    body: form,
  });

  const data = (await res.json().catch(() => ({}))) as TelegramSendResponse;
  if (!res.ok || !data.ok || !data.result) {
    throw new Error(data.description || `Telegram upload failed (${res.status})`);
  }

  const fileId =
    data.result.document?.file_id ||
    data.result.video?.file_id ||
    data.result.audio?.file_id ||
    data.result.animation?.file_id ||
    data.result.photo?.[data.result.photo.length - 1]?.file_id;

  if (!fileId) {
    throw new Error("Telegram did not return a file_id for this upload.");
  }

  return `tg:${data.result.message_id}:${fileId}`;
}

export async function putFileBytes(
  env: AppEnv,
  storageKey: string,
  bytes: Uint8Array,
  mimeType: string,
  options?: { filename?: string; caption?: string }
): Promise<{ backend: StorageBackend; storageKey: string }> {
  if (env.FILES) {
    await env.FILES.put(storageKey, bytes, {
      httpMetadata: { contentType: mimeType },
    });
    return { backend: "r2", storageKey };
  }

  if (isTelegramStorageConfigured(env)) {
    const tgKey = await uploadToTelegram(
      env,
      bytes,
      options?.filename || "file",
      mimeType,
      options?.caption
    );
    return { backend: "telegram", storageKey: tgKey };
  }

  // Fallback: chunked base64 in D1 file_blobs (works immediately before R2/Telegram is configured)
  const b64 = bytesToBase64(bytes);
  const stmts: D1PreparedStatement[] = [];
  let index = 0;
  for (let offset = 0; offset < b64.length; offset += D1_CHUNK_CHARS) {
    stmts.push(
      env.DB.prepare(
        "INSERT INTO file_blobs (storage_key, chunk_index, data_base64) VALUES (?, ?, ?)"
      ).bind(storageKey, index++, b64.slice(offset, offset + D1_CHUNK_CHARS))
    );
  }
  if (stmts.length > 0) {
    await env.DB.batch(stmts);
  }
  return { backend: "d1", storageKey };
}

export async function getFileStreamOrBytes(
  env: AppEnv,
  file: Pick<FileRecord, "storage_backend" | "storage_key">
): Promise<BodyInit | null> {
  if (file.storage_backend === "r2" && env.FILES) {
    const obj = await env.FILES.get(file.storage_key);
    if (!obj) return null;
    return obj.body;
  }

  if (file.storage_backend === "telegram") {
    if (!isTelegramStorageConfigured(env)) return null;
    const parsed = parseTelegramKey(file.storage_key);
    if (!parsed) return null;
    const token = env.TELEGRAM_BOT_TOKEN!.trim();

    const metaRes = await fetch(
      `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(parsed.fileId)}`
    );
    const meta = (await metaRes.json().catch(() => ({}))) as TelegramGetFileResponse;
    if (!metaRes.ok || !meta.ok || !meta.result?.file_path) {
      return null;
    }

    const fileRes = await fetch(
      `https://api.telegram.org/file/bot${token}/${meta.result.file_path}`
    );
    if (!fileRes.ok || !fileRes.body) return null;
    return fileRes.body;
  }

  const rows = await env.DB.prepare(
    "SELECT data_base64 FROM file_blobs WHERE storage_key = ? ORDER BY chunk_index ASC"
  )
    .bind(file.storage_key)
    .all<{ data_base64: string }>();

  if (!rows.results || rows.results.length === 0) return null;
  const fullB64 = rows.results.map((r) => r.data_base64).join("");
  return base64ToBytes(fullB64);
}

export async function deleteStoredFile(
  env: AppEnv,
  file: Pick<FileRecord, "storage_backend" | "storage_key">
): Promise<void> {
  if (file.storage_backend === "r2" && env.FILES) {
    await env.FILES.delete(file.storage_key);
    return;
  }

  if (file.storage_backend === "telegram") {
    if (!isTelegramStorageConfigured(env)) return;
    const parsed = parseTelegramKey(file.storage_key);
    if (!parsed || parsed.messageId === null) return;
    const token = env.TELEGRAM_BOT_TOKEN!.trim();
    const chatId = env.TELEGRAM_CHAT_ID!.trim();

    await fetch(`https://api.telegram.org/bot${token}/deleteMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, message_id: parsed.messageId }),
    }).catch(() => {
      // Message may already be deleted manually in Telegram; ignore safely
    });
    return;
  }

  await env.DB.prepare("DELETE FROM file_blobs WHERE storage_key = ?")
    .bind(file.storage_key)
    .run();
}
