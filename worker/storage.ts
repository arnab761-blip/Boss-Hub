import type { AppEnv, FileRecord } from "./types";

const D1_CHUNK_CHARS = 600_000; // ~450 KB raw per row (safe under D1's 1 MB row limit)
export const MAX_UPLOAD_BYTES_R2 = 25 * 1024 * 1024; // 25 MB on R2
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

export function getMaxUploadBytes(env: AppEnv): number {
  return env.FILES ? MAX_UPLOAD_BYTES_R2 : MAX_UPLOAD_BYTES_D1;
}

export async function putFileBytes(
  env: AppEnv,
  storageKey: string,
  bytes: Uint8Array,
  mimeType: string
): Promise<"r2" | "d1"> {
  if (env.FILES) {
    await env.FILES.put(storageKey, bytes, {
      httpMetadata: { contentType: mimeType },
    });
    return "r2";
  }

  // Fallback: chunked base64 in D1 file_blobs (works immediately before R2 is enabled)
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
  return "d1";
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
  await env.DB.prepare("DELETE FROM file_blobs WHERE storage_key = ?")
    .bind(file.storage_key)
    .run();
}
