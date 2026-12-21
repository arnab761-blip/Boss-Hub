import {
  getSession,
  handleAuthStatus,
  handleDevLogin,
  handleGoogleCallback,
  handleGoogleStart,
  handleLogout,
  handleLogoutAll,
} from "./auth";
import { ChatRoomDO } from "./durable-object";
import { ensureSchema } from "./schema";
import {
  deleteStoredFile,
  getActiveStorageBackend,
  getFileStreamOrBytes,
  getMaxUploadBytes,
  isTelegramStorageConfigured,
  putFileBytes,
} from "./storage";
import type {
  AppEnv,
  AuthUser,
  FileRecord,
  MessageDTO,
  ReactionGroup,
  SessionContext,
  SourceTag,
  UserRole,
} from "./types";
import { errorResponse, jsonResponse, logJson, newId, nowSql, sanitizeSource } from "./types";

export { ChatRoomDO };

const WORKSPACE_ROOM = "workspace";

function broadcastWorkspace(
  env: AppEnv,
  ctx: ExecutionContext,
  type: string,
  payload: unknown
): void {
  const stub = env.CHAT_ROOM.getByName(WORKSPACE_ROOM);
  ctx.waitUntil(
    stub.broadcast({ type, payload }).catch((err) => {
      logJson("error", "ws_broadcast_failed", { type, error: String(err) });
    })
  );
}

function slugify(input: string): string {
  const clean = input
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return clean || `project-${Math.random().toString(36).slice(2, 7)}`;
}

async function hydrateMessages(env: AppEnv, rawRows: Array<Record<string, unknown>>): Promise<MessageDTO[]> {
  if (rawRows.length === 0) return [];
  const messageIds = rawRows.map((r) => String(r.id));
  const placeholders = messageIds.map(() => "?").join(",");

  const [reactionsRes, filesRes] = await Promise.all([
    env.DB.prepare(
      `SELECT message_id, user_id, emoji FROM reactions WHERE message_id IN (${placeholders})`
    )
      .bind(...messageIds)
      .all<{ message_id: string; user_id: string; emoji: string }>(),
    env.DB.prepare(
      `SELECT f.*, u.name AS uploader_name, c.name AS channel_name
       FROM files f
       LEFT JOIN users u ON u.id = f.user_id
       LEFT JOIN channels c ON c.id = f.channel_id
       WHERE f.message_id IN (${placeholders})
       ORDER BY f.created_at ASC`
    )
      .bind(...messageIds)
      .all<FileRecord>(),
  ]);

  const replyIds = Array.from(
    new Set(rawRows.map((r) => (r.reply_to_id ? String(r.reply_to_id) : null)).filter(Boolean) as string[])
  );
  const replyMap = new Map<string, { id: string; author_name: string; body: string }>();
  if (replyIds.length > 0) {
    const rp = replyIds.map(() => "?").join(",");
    const repliesRes = await env.DB.prepare(
      `SELECT m.id, m.body, m.deleted_at, u.name AS author_name
       FROM messages m
       JOIN users u ON u.id = m.user_id
       WHERE m.id IN (${rp})`
    )
      .bind(...replyIds)
      .all<{ id: string; body: string; deleted_at: string | null; author_name: string }>();
    for (const r of repliesRes.results || []) {
      replyMap.set(r.id, {
        id: r.id,
        author_name: r.author_name,
        body: r.deleted_at ? "Message deleted" : r.body.slice(0, 120),
      });
    }
  }

  const reactionMap = new Map<string, Map<string, string[]>>();
  for (const row of reactionsRes.results || []) {
    if (!reactionMap.has(row.message_id)) reactionMap.set(row.message_id, new Map());
    const emap = reactionMap.get(row.message_id)!;
    if (!emap.has(row.emoji)) emap.set(row.emoji, []);
    emap.get(row.emoji)!.push(row.user_id);
  }

  const fileMap = new Map<string, FileRecord[]>();
  for (const f of filesRes.results || []) {
    if (!f.message_id) continue;
    if (!fileMap.has(f.message_id)) fileMap.set(f.message_id, []);
    fileMap.get(f.message_id)!.push(f);
  }

  return rawRows.map((r) => {
    const id = String(r.id);
    const emap = reactionMap.get(id);
    const reactions: ReactionGroup[] = emap
      ? Array.from(emap.entries()).map(([emoji, user_ids]) => ({
          emoji,
          count: user_ids.length,
          user_ids,
        }))
      : [];
    const replyId = r.reply_to_id ? String(r.reply_to_id) : null;
    return {
      id,
      channel_id: String(r.channel_id),
      user_id: String(r.user_id),
      author_name: String(r.author_name || "Member"),
      author_email: String(r.author_email || ""),
      author_avatar: r.author_avatar ? String(r.author_avatar) : null,
      body: r.deleted_at ? "" : String(r.body || ""),
      reply_to_id: replyId,
      reply_preview: replyId ? replyMap.get(replyId) ?? null : null,
      source_tag: sanitizeSource(r.source_tag),
      is_pinned: Boolean(r.is_pinned),
      edited_at: r.edited_at ? String(r.edited_at) : null,
      deleted_at: r.deleted_at ? String(r.deleted_at) : null,
      created_at: String(r.created_at),
      reactions,
      files: fileMap.get(id) || [],
    };
  });
}

async function getMessageById(env: AppEnv, messageId: string): Promise<MessageDTO | null> {
  const row = await env.DB.prepare(
    `SELECT m.*, u.name AS author_name, u.email AS author_email, u.avatar_url AS author_avatar
     FROM messages m
     JOIN users u ON u.id = m.user_id
     WHERE m.id = ?`
  )
    .bind(messageId)
    .first<Record<string, unknown>>();
  if (!row) return null;
  const list = await hydrateMessages(env, [row]);
  return list[0] ?? null;
}

async function listChannelsForUser(env: AppEnv, userId: string) {
  const res = await env.DB.prepare(
    `SELECT
       c.id, c.slug, c.name, c.description, c.kind, c.color, c.is_archived, c.created_by, c.created_at,
       (SELECT COUNT(*) FROM files f WHERE f.channel_id = c.id) AS file_count,
       (SELECT COUNT(*) FROM messages m WHERE m.channel_id = c.id AND m.is_pinned = 1 AND m.deleted_at IS NULL) AS pinned_count,
       (SELECT COUNT(*) FROM tasks t WHERE t.channel_id = c.id AND t.status != 'done') AS open_task_count,
       (SELECT m.body FROM messages m WHERE m.channel_id = c.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS last_message_body,
       (SELECT m.created_at FROM messages m WHERE m.channel_id = c.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS last_message_at,
       (SELECT u.name FROM messages m JOIN users u ON u.id = m.user_id WHERE m.channel_id = c.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS last_message_author,
       (SELECT COUNT(*) FROM messages m
        LEFT JOIN read_receipts rr ON rr.channel_id = c.id AND rr.user_id = ?
        WHERE m.channel_id = c.id
          AND m.deleted_at IS NULL
          AND m.user_id != ?
          AND m.created_at > COALESCE(rr.last_read_at, '1970-01-01 00:00:00')
       ) AS unread_count
     FROM channels c
     WHERE c.is_archived = 0
     ORDER BY (CASE WHEN c.id = 'ch_general' THEN 0 ELSE 1 END), COALESCE(last_message_at, c.created_at) DESC`
  )
    .bind(userId, userId)
    .all<Record<string, unknown>>();

  return res.results || [];
}

function requireAdmin(session: SessionContext): Response | null {
  if (session.user.role !== "admin") {
    return errorResponse("Only workspace admins can perform this action.", 403);
  }
  return null;
}

function safeFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() || "file";
  return base.replace(/[\r\n"<>|:*?]/g, "_").slice(0, 180) || "file";
}

function isPreviewableInline(mimeType: string): boolean {
  return (
    mimeType.startsWith("image/") ||
    mimeType.startsWith("video/") ||
    mimeType.startsWith("audio/") ||
    mimeType === "application/pdf" ||
    mimeType.startsWith("text/plain")
  );
}

async function handleApiRequest(
  request: Request,
  env: AppEnv,
  ctx: ExecutionContext
): Promise<Response> {
  await ensureSchema(env.DB);
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // ---- Public Auth Routes ----
  if (path === "/api/auth/status" && method === "GET") {
    return handleAuthStatus(request, env);
  }
  if (path === "/api/auth/google" && method === "GET") {
    return handleGoogleStart(request, env);
  }
  if (path === "/api/auth/google/callback" && method === "GET") {
    return handleGoogleCallback(request, env);
  }
  if (path === "/api/auth/dev-login" && method === "POST") {
    return handleDevLogin(request, env);
  }
  if (path === "/api/auth/logout" && method === "POST") {
    return handleLogout(request, env);
  }

  // ---- Require Auth for all remaining /api/* routes ----
  const session = await getSession(request, env);
  if (!session) {
    return errorResponse("Authentication required.", 401);
  }

  // Refresh last_seen_at softly in background
  ctx.waitUntil(
    env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?")
      .bind(nowSql(), session.user.id)
      .run()
      .catch(() => {})
  );

  // ---- Authenticated Auth Routes ----
  if (path === "/api/auth/me" && method === "GET") {
    const settings = await env.DB.prepare(
      "SELECT workspace_name, allow_public_signup FROM workspace_settings WHERE id = 1"
    ).first<{ workspace_name: string; allow_public_signup: number }>();

    return jsonResponse({
      user: session.user,
      workspace: {
        name: settings?.workspace_name || env.WORKSPACE_NAME || "Boss Hub",
        allowPublicSignup: Boolean(settings?.allow_public_signup),
        r2Enabled: Boolean(env.FILES),
        telegramEnabled: isTelegramStorageConfigured(env),
        storageBackend: getActiveStorageBackend(env),
        maxUploadBytes: getMaxUploadBytes(env),
      },
    });
  }

  if (path === "/api/auth/logout-all" && method === "POST") {
    return handleLogoutAll(request, env, session);
  }

  if (path === "/api/auth/sessions" && method === "GET") {
    const rows = await env.DB.prepare(
      "SELECT token_hash, user_agent, created_at, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC"
    )
      .bind(session.user.id)
      .all<{ token_hash: string; user_agent: string | null; created_at: string; expires_at: string }>();
    return jsonResponse({
      sessions: (rows.results || []).map((s) => ({
        id: s.token_hash.slice(0, 12),
        user_agent: s.user_agent || "Unknown device",
        created_at: s.created_at,
        expires_at: s.expires_at,
        is_current: s.token_hash === session.tokenHash,
      })),
    });
  }

  // ---- Realtime WebSocket Upgrade ----
  if (path === "/api/ws" && method === "GET") {
    if (request.headers.get("Upgrade") !== "websocket") {
      return errorResponse("Expected WebSocket upgrade.", 426);
    }
    const stub = env.CHAT_ROOM.getByName(WORKSPACE_ROOM);
    const wsUrl = new URL(request.url);
    wsUrl.searchParams.set("userId", session.user.id);
    wsUrl.searchParams.set("name", session.user.name);
    if (session.user.avatar_url) {
      wsUrl.searchParams.set("avatarUrl", session.user.avatar_url);
    }
    return stub.fetch(new Request(wsUrl.toString(), request));
  }

  // ---- Workspace Settings ----
  if (path === "/api/workspace/settings" && method === "PATCH") {
    const denied = requireAdmin(session);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as {
      workspaceName?: string;
      allowPublicSignup?: boolean;
    };
    if (typeof body.workspaceName === "string" && body.workspaceName.trim()) {
      await env.DB.prepare(
        "UPDATE workspace_settings SET workspace_name = ?, updated_at = ? WHERE id = 1"
      )
        .bind(body.workspaceName.trim().slice(0, 60), nowSql())
        .run();
    }
    if (typeof body.allowPublicSignup === "boolean") {
      await env.DB.prepare(
        "UPDATE workspace_settings SET allow_public_signup = ?, updated_at = ? WHERE id = 1"
      )
        .bind(body.allowPublicSignup ? 1 : 0, nowSql())
        .run();
    }
    const updated = await env.DB.prepare(
      "SELECT workspace_name, allow_public_signup FROM workspace_settings WHERE id = 1"
    ).first<{ workspace_name: string; allow_public_signup: number }>();

    broadcastWorkspace(env, ctx, "workspace:updated", {
      name: updated?.workspace_name || "Boss Hub",
      allowPublicSignup: Boolean(updated?.allow_public_signup),
    });

    return jsonResponse({
      name: updated?.workspace_name || "Boss Hub",
      allowPublicSignup: Boolean(updated?.allow_public_signup),
    });
  }

  // ---- Members & Invite Allowlist ----
  if (path === "/api/members" && method === "GET") {
    const [usersRes, allowedRes] = await Promise.all([
      env.DB.prepare(
        "SELECT id, email, name, avatar_url, role, status, last_seen_at, created_at FROM users ORDER BY (CASE WHEN role = 'admin' THEN 0 ELSE 1 END), name ASC"
      ).all<AuthUser>(),
      env.DB.prepare(
        "SELECT email, role, display_name, added_by, created_at FROM allowed_emails ORDER BY created_at DESC"
      ).all<{ email: string; role: UserRole; display_name: string | null; added_by: string | null; created_at: string }>(),
    ]);
    return jsonResponse({
      members: usersRes.results || [],
      allowedEmails: session.user.role === "admin" ? allowedRes.results || [] : [],
    });
  }

  if (path === "/api/members/allow" && method === "POST") {
    const denied = requireAdmin(session);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      role?: UserRole;
      displayName?: string;
    };
    const email = (body.email || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return errorResponse("Please enter a valid Gmail / email address.", 400);
    }
    const role: UserRole = body.role === "admin" ? "admin" : "member";
    const displayName = body.displayName?.trim().slice(0, 60) || null;

    await env.DB.prepare(
      `INSERT INTO allowed_emails (email, role, display_name, added_by)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET role = excluded.role, display_name = COALESCE(excluded.display_name, allowed_emails.display_name)`
    )
      .bind(email, role, displayName, session.user.email)
      .run();

    return jsonResponse({ ok: true, email, role, display_name: displayName }, 201);
  }

  const allowDeleteMatch = path.match(/^\/api\/members\/allow\/(.+)$/);
  if (allowDeleteMatch && method === "DELETE") {
    const denied = requireAdmin(session);
    if (denied) return denied;
    const targetEmail = decodeURIComponent(allowDeleteMatch[1]).trim().toLowerCase();
    if (targetEmail === session.user.email.toLowerCase()) {
      return errorResponse("You cannot remove your own email.", 400);
    }
    await env.DB.prepare("DELETE FROM allowed_emails WHERE LOWER(email) = ?")
      .bind(targetEmail)
      .run();
    return jsonResponse({ ok: true });
  }

  const memberPatchMatch = path.match(/^\/api\/members\/([^/]+)$/);
  if (memberPatchMatch && method === "PATCH") {
    const denied = requireAdmin(session);
    if (denied) return denied;
    const memberId = decodeURIComponent(memberPatchMatch[1]);
    const body = (await request.json().catch(() => ({}))) as {
      role?: UserRole;
      status?: "active" | "disabled";
    };
    if (memberId === session.user.id && body.status === "disabled") {
      return errorResponse("You cannot disable your own account.", 400);
    }
    if (body.role === "admin" || body.role === "member") {
      await env.DB.prepare("UPDATE users SET role = ? WHERE id = ?").bind(body.role, memberId).run();
    }
    if (body.status === "active" || body.status === "disabled") {
      await env.DB.prepare("UPDATE users SET status = ? WHERE id = ?").bind(body.status, memberId).run();
      if (body.status === "disabled") {
        await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(memberId).run();
      }
    }
    return jsonResponse({ ok: true });
  }

  // ---- Channels ----
  if (path === "/api/channels" && method === "GET") {
    const channels = await listChannelsForUser(env, session.user.id);
    return jsonResponse({ channels });
  }

  if (path === "/api/channels" && method === "POST") {
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      description?: string;
      kind?: "channel" | "dm";
      color?: string;
    };
    const name = (body.name || "").trim().slice(0, 50);
    if (!name) return errorResponse("Channel / project name is required.", 400);

    const id = newId("ch");
    let slug = slugify(name);
    const existingSlug = await env.DB.prepare("SELECT id FROM channels WHERE slug = ?").bind(slug).first();
    if (existingSlug) {
      slug = `${slug}-${id.slice(-4)}`;
    }
    const kind = body.kind === "dm" ? "dm" : "channel";
    const color = /^#[0-9a-fA-F]{6}$/.test(body.color || "") ? body.color! : "#0084FF";
    const description = (body.description || "").trim().slice(0, 200);

    await env.DB.prepare(
      "INSERT INTO channels (id, slug, name, description, kind, color, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(id, slug, name, description, kind, color, session.user.id)
      .run();

    const channel = await env.DB.prepare("SELECT * FROM channels WHERE id = ?").bind(id).first();
    broadcastWorkspace(env, ctx, "channel:updated", { channel });
    return jsonResponse({ channel }, 201);
  }

  const channelMatch = path.match(/^\/api\/channels\/([^/]+)$/);
  if (channelMatch && method === "PATCH") {
    const channelId = decodeURIComponent(channelMatch[1]);
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      description?: string;
      color?: string;
      is_archived?: boolean;
    };
    if (typeof body.name === "string" && body.name.trim()) {
      await env.DB.prepare("UPDATE channels SET name = ? WHERE id = ?")
        .bind(body.name.trim().slice(0, 50), channelId)
        .run();
    }
    if (typeof body.description === "string") {
      await env.DB.prepare("UPDATE channels SET description = ? WHERE id = ?")
        .bind(body.description.trim().slice(0, 200), channelId)
        .run();
    }
    if (typeof body.color === "string" && /^#[0-9a-fA-F]{6}$/.test(body.color)) {
      await env.DB.prepare("UPDATE channels SET color = ? WHERE id = ?")
        .bind(body.color, channelId)
        .run();
    }
    if (typeof body.is_archived === "boolean" && channelId !== "ch_general") {
      const denied = requireAdmin(session);
      if (denied) return denied;
      await env.DB.prepare("UPDATE channels SET is_archived = ? WHERE id = ?")
        .bind(body.is_archived ? 1 : 0, channelId)
        .run();
    }
    broadcastWorkspace(env, ctx, "channel:updated", { channelId });
    return jsonResponse({ ok: true });
  }

  if (channelMatch && method === "DELETE") {
    const denied = requireAdmin(session);
    if (denied) return denied;
    const channelId = decodeURIComponent(channelMatch[1]);
    if (channelId === "ch_general") {
      return errorResponse("The default General channel cannot be deleted.", 400);
    }
    // Delete stored file blobs first
    const chFiles = await env.DB.prepare(
      "SELECT storage_backend, storage_key FROM files WHERE channel_id = ?"
    )
      .bind(channelId)
      .all<{ storage_backend: "r2" | "d1"; storage_key: string }>();
    for (const f of chFiles.results || []) {
      await deleteStoredFile(env, f);
    }
    await env.DB.prepare("DELETE FROM channels WHERE id = ?").bind(channelId).run();
    broadcastWorkspace(env, ctx, "channel:updated", { deletedChannelId: channelId });
    return jsonResponse({ ok: true });
  }

  const readMatch = path.match(/^\/api\/channels\/([^/]+)\/read$/);
  if (readMatch && method === "POST") {
    const channelId = decodeURIComponent(readMatch[1]);
    await env.DB.prepare(
      `INSERT INTO read_receipts (channel_id, user_id, last_read_at)
       VALUES (?, ?, ?)
       ON CONFLICT(channel_id, user_id) DO UPDATE SET last_read_at = excluded.last_read_at`
    )
      .bind(channelId, session.user.id, nowSql())
      .run();
    return jsonResponse({ ok: true });
  }

  // ---- Messages ----
  const messagesMatch = path.match(/^\/api\/channels\/([^/]+)\/messages$/);
  if (messagesMatch && method === "GET") {
    const channelId = decodeURIComponent(messagesMatch[1]);
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 100);
    const before = url.searchParams.get("before");

    let stmt;
    if (before) {
      stmt = env.DB.prepare(
        `SELECT m.*, u.name AS author_name, u.email AS author_email, u.avatar_url AS author_avatar
         FROM messages m
         JOIN users u ON u.id = m.user_id
         WHERE m.channel_id = ? AND m.created_at < ?
         ORDER BY m.created_at DESC
         LIMIT ?`
      ).bind(channelId, before, limit);
    } else {
      stmt = env.DB.prepare(
        `SELECT m.*, u.name AS author_name, u.email AS author_email, u.avatar_url AS author_avatar
         FROM messages m
         JOIN users u ON u.id = m.user_id
         WHERE m.channel_id = ?
         ORDER BY m.created_at DESC
         LIMIT ?`
      ).bind(channelId, limit);
    }

    const rows = await stmt.all<Record<string, unknown>>();
    const rawList = (rows.results || []).reverse();
    const messages = await hydrateMessages(env, rawList);

    const pinnedRows = await env.DB.prepare(
      `SELECT m.*, u.name AS author_name, u.email AS author_email, u.avatar_url AS author_avatar
       FROM messages m
       JOIN users u ON u.id = m.user_id
       WHERE m.channel_id = ? AND m.is_pinned = 1 AND m.deleted_at IS NULL
       ORDER BY m.created_at DESC`
    )
      .bind(channelId)
      .all<Record<string, unknown>>();
    const pinned = await hydrateMessages(env, pinnedRows.results || []);

    return jsonResponse({
      messages,
      pinned,
      hasMore: (rows.results || []).length === limit,
    });
  }

  if (messagesMatch && method === "POST") {
    const channelId = decodeURIComponent(messagesMatch[1]);
    const channelRow = await env.DB.prepare("SELECT id, name FROM channels WHERE id = ?")
      .bind(channelId)
      .first<{ id: string; name: string }>();
    if (!channelRow) return errorResponse("Channel not found.", 404);

    const body = (await request.json().catch(() => ({}))) as {
      body?: string;
      replyToId?: string | null;
      sourceTag?: SourceTag;
      isPinned?: boolean;
    };
    const text = (body.body || "").trim();
    if (!text) return errorResponse("Message cannot be empty.", 400);
    if (text.length > 8000) return errorResponse("Message is too long (max 8000 chars).", 400);

    const id = newId("msg");
    const createdAt = nowSql();
    const sourceTag = sanitizeSource(body.sourceTag);

    await env.DB.prepare(
      `INSERT INTO messages (id, channel_id, user_id, body, reply_to_id, source_tag, is_pinned, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, channelId, session.user.id, text, body.replyToId || null, sourceTag, body.isPinned ? 1 : 0, createdAt)
      .run();

    await env.DB.prepare(
      `INSERT INTO read_receipts (channel_id, user_id, last_read_at)
       VALUES (?, ?, ?)
       ON CONFLICT(channel_id, user_id) DO UPDATE SET last_read_at = excluded.last_read_at`
    )
      .bind(channelId, session.user.id, createdAt)
      .run();

    const message = await getMessageById(env, id);
    broadcastWorkspace(env, ctx, "message:created", { message });
    return jsonResponse({ message }, 201);
  }

  const singleMsgMatch = path.match(/^\/api\/messages\/([^/]+)$/);
  if (singleMsgMatch && method === "PATCH") {
    const messageId = decodeURIComponent(singleMsgMatch[1]);
    const existing = await env.DB.prepare(
      "SELECT id, channel_id, user_id, deleted_at FROM messages WHERE id = ?"
    )
      .bind(messageId)
      .first<{ id: string; channel_id: string; user_id: string; deleted_at: string | null }>();
    if (!existing) return errorResponse("Message not found.", 404);
    if (existing.deleted_at) return errorResponse("Deleted message cannot be edited.", 400);

    const body = (await request.json().catch(() => ({}))) as {
      body?: string;
      isPinned?: boolean;
      sourceTag?: SourceTag;
    };

    if (typeof body.body === "string") {
      if (existing.user_id !== session.user.id && session.user.role !== "admin") {
        return errorResponse("You can only edit your own messages.", 403);
      }
      const trimmed = body.body.trim();
      if (!trimmed) return errorResponse("Message cannot be empty.", 400);
      await env.DB.prepare("UPDATE messages SET body = ?, edited_at = ? WHERE id = ?")
        .bind(trimmed.slice(0, 8000), nowSql(), messageId)
        .run();
    }

    if (typeof body.isPinned === "boolean") {
      await env.DB.prepare("UPDATE messages SET is_pinned = ? WHERE id = ?")
        .bind(body.isPinned ? 1 : 0, messageId)
        .run();
    }

    if (typeof body.sourceTag === "string") {
      await env.DB.prepare("UPDATE messages SET source_tag = ? WHERE id = ?")
        .bind(sanitizeSource(body.sourceTag), messageId)
        .run();
    }

    const updated = await getMessageById(env, messageId);
    broadcastWorkspace(env, ctx, "message:updated", { message: updated });
    return jsonResponse({ message: updated });
  }

  if (singleMsgMatch && method === "DELETE") {
    const messageId = decodeURIComponent(singleMsgMatch[1]);
    const existing = await env.DB.prepare(
      "SELECT id, channel_id, user_id FROM messages WHERE id = ?"
    )
      .bind(messageId)
      .first<{ id: string; channel_id: string; user_id: string }>();
    if (!existing) return errorResponse("Message not found.", 404);
    if (existing.user_id !== session.user.id && session.user.role !== "admin") {
      return errorResponse("You can only delete your own messages.", 403);
    }

    await env.DB.prepare("UPDATE messages SET deleted_at = ?, is_pinned = 0 WHERE id = ?")
      .bind(nowSql(), messageId)
      .run();

    broadcastWorkspace(env, ctx, "message:deleted", {
      messageId,
      channelId: existing.channel_id,
    });
    return jsonResponse({ ok: true });
  }

  const reactMatch = path.match(/^\/api\/messages\/([^/]+)\/reactions$/);
  if (reactMatch && method === "POST") {
    const messageId = decodeURIComponent(reactMatch[1]);
    const body = (await request.json().catch(() => ({}))) as { emoji?: string };
    const emoji = (body.emoji || "").trim().slice(0, 12);
    if (!emoji) return errorResponse("Emoji is required.", 400);

    const existing = await env.DB.prepare(
      "SELECT 1 FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?"
    )
      .bind(messageId, session.user.id, emoji)
      .first();

    if (existing) {
      await env.DB.prepare(
        "DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?"
      )
        .bind(messageId, session.user.id, emoji)
        .run();
    } else {
      await env.DB.prepare(
        "INSERT INTO reactions (message_id, user_id, emoji) VALUES (?, ?, ?)"
      )
        .bind(messageId, session.user.id, emoji)
        .run();
    }

    const updated = await getMessageById(env, messageId);
    if (updated) {
      broadcastWorkspace(env, ctx, "message:updated", { message: updated });
    }
    return jsonResponse({ message: updated });
  }

  // ---- Files / Central PDF Vault ----
  if (path === "/api/files" && method === "GET") {
    const channelId = url.searchParams.get("channelId") || "";
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const typeFilter = url.searchParams.get("type") || "all";

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (channelId) {
      conditions.push("f.channel_id = ?");
      params.push(channelId);
    }
    if (q) {
      conditions.push("LOWER(f.filename) LIKE ?");
      params.push(`%${q}%`);
    }
    if (typeFilter === "pdf") {
      conditions.push("f.mime_type = 'application/pdf'");
    } else if (typeFilter === "image") {
      conditions.push("f.mime_type LIKE 'image/%'");
    } else if (typeFilter === "doc") {
      conditions.push("f.mime_type NOT LIKE 'image/%' AND f.mime_type != 'application/pdf'");
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const res = await env.DB.prepare(
      `SELECT f.*, u.name AS uploader_name, c.name AS channel_name
       FROM files f
       LEFT JOIN users u ON u.id = f.user_id
       LEFT JOIN channels c ON c.id = f.channel_id
       ${where}
       ORDER BY f.created_at DESC
       LIMIT 200`
    )
      .bind(...params)
      .all<FileRecord>();

    return jsonResponse({
      files: res.results || [],
      storageBackend: getActiveStorageBackend(env),
      maxUploadBytes: getMaxUploadBytes(env),
    });
  }

  const uploadMatch = path.match(/^\/api\/channels\/([^/]+)\/files$/);
  if (uploadMatch && method === "POST") {
    const channelId = decodeURIComponent(uploadMatch[1]);
    const channelRow = await env.DB.prepare("SELECT id, name FROM channels WHERE id = ?")
      .bind(channelId)
      .first<{ id: string; name: string }>();
    if (!channelRow) return errorResponse("Channel not found.", 404);

    const formData = await request.formData();
    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      return errorResponse("No file uploaded.", 400);
    }

    const maxBytes = getMaxUploadBytes(env);
    if (fileEntry.size === 0) {
      return errorResponse("Uploaded file is empty.", 400);
    }
    if (fileEntry.size > maxBytes) {
      const mb = Math.round(maxBytes / (1024 * 1024));
      return errorResponse(`File too large. Current max size is ${mb} MB.`, 413);
    }

    const caption = String(formData.get("caption") || "").trim();
    const sourceTag = sanitizeSource(formData.get("sourceTag"));
    const replyToId = formData.get("replyToId") ? String(formData.get("replyToId")) : null;

    const cleanName = safeFilename(fileEntry.name);
    const mimeType = fileEntry.type || "application/octet-stream";
    const bytes = new Uint8Array(await fileEntry.arrayBuffer());

    const fileId = newId("file");
    const msgId = newId("msg");
    const createdAt = nowSql();
    const rawStorageKey = `${channelId}/${fileId}-${cleanName}`;
    const stored = await putFileBytes(env, rawStorageKey, bytes, mimeType, {
      filename: cleanName,
      caption: `[Boss Hub • ${channelRow.name}] ${cleanName} — by ${session.user.name}${caption ? `\n${caption}` : ""}`,
    });

    // Atomically insert message + file record so partial empty bubbles can never happen.
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO messages (id, channel_id, user_id, body, reply_to_id, source_tag, is_pinned, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
      ).bind(msgId, channelId, session.user.id, caption, replyToId, sourceTag, createdAt),
      env.DB.prepare(
        `INSERT INTO files (id, channel_id, message_id, user_id, filename, mime_type, size_bytes, storage_backend, storage_key, source_tag, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        fileId,
        channelId,
        msgId,
        session.user.id,
        cleanName,
        mimeType,
        bytes.byteLength,
        stored.backend,
        stored.storageKey,
        sourceTag,
        createdAt
      ),
      env.DB.prepare(
        `INSERT INTO read_receipts (channel_id, user_id, last_read_at)
         VALUES (?, ?, ?)
         ON CONFLICT(channel_id, user_id) DO UPDATE SET last_read_at = excluded.last_read_at`
      ).bind(channelId, session.user.id, createdAt),
    ]);

    const message = await getMessageById(env, msgId);
    const fileRecord = await env.DB.prepare(
      `SELECT f.*, u.name AS uploader_name, c.name AS channel_name
       FROM files f
       LEFT JOIN users u ON u.id = f.user_id
       LEFT JOIN channels c ON c.id = f.channel_id
       WHERE f.id = ?`
    )
      .bind(fileId)
      .first<FileRecord>();

    broadcastWorkspace(env, ctx, "message:created", { message });
    broadcastWorkspace(env, ctx, "file:uploaded", { file: fileRecord });

    return jsonResponse({ message, file: fileRecord }, 201);
  }

  const fileContentMatch = path.match(/^\/api\/files\/([^/]+)\/content$/);
  if (fileContentMatch && method === "GET") {
    const fileId = decodeURIComponent(fileContentMatch[1]);
    const file = await env.DB.prepare("SELECT * FROM files WHERE id = ?")
      .bind(fileId)
      .first<FileRecord>();
    if (!file) return errorResponse("File not found.", 404);

    const payload = await getFileStreamOrBytes(env, file);
    if (!payload) return errorResponse("Stored file content is missing.", 404);

    const forceDownload = url.searchParams.get("download") === "1";
    const disposition =
      !forceDownload && isPreviewableInline(file.mime_type) ? "inline" : "attachment";

    return new Response(payload, {
      status: 200,
      headers: {
        "Content-Type": file.mime_type || "application/octet-stream",
        "Content-Disposition": `${disposition}; filename="${safeFilename(file.filename)}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const singleFileMatch = path.match(/^\/api\/files\/([^/]+)$/);
  if (singleFileMatch && method === "DELETE") {
    const fileId = decodeURIComponent(singleFileMatch[1]);
    const file = await env.DB.prepare("SELECT * FROM files WHERE id = ?")
      .bind(fileId)
      .first<FileRecord>();
    if (!file) return errorResponse("File not found.", 404);
    if (file.user_id !== session.user.id && session.user.role !== "admin") {
      return errorResponse("You can only delete your own files.", 403);
    }

    await deleteStoredFile(env, file);
    await env.DB.prepare("DELETE FROM files WHERE id = ?").bind(fileId).run();
    broadcastWorkspace(env, ctx, "file:deleted", { fileId, channelId: file.channel_id });
    return jsonResponse({ ok: true });
  }

  // ---- Global Search ----
  if (path === "/api/search" && method === "GET") {
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const channelId = url.searchParams.get("channelId") || "";
    const source = url.searchParams.get("source") || "";

    if (!q && !source) {
      return jsonResponse({ messages: [], files: [] });
    }

    const msgConds: string[] = ["m.deleted_at IS NULL"];
    const msgParams: unknown[] = [];
    if (q) {
      msgConds.push("LOWER(m.body) LIKE ?");
      msgParams.push(`%${q}%`);
    }
    if (channelId) {
      msgConds.push("m.channel_id = ?");
      msgParams.push(channelId);
    }
    if (source) {
      msgConds.push("m.source_tag = ?");
      msgParams.push(sanitizeSource(source));
    }

    const fileConds: string[] = [];
    const fileParams: unknown[] = [];
    if (q) {
      fileConds.push("LOWER(f.filename) LIKE ?");
      fileParams.push(`%${q}%`);
    }
    if (channelId) {
      fileConds.push("f.channel_id = ?");
      fileParams.push(channelId);
    }
    if (source) {
      fileConds.push("f.source_tag = ?");
      fileParams.push(sanitizeSource(source));
    }

    const [msgRows, fileRows] = await Promise.all([
      env.DB.prepare(
        `SELECT m.*, u.name AS author_name, u.email AS author_email, u.avatar_url AS author_avatar, c.name AS channel_name
         FROM messages m
         JOIN users u ON u.id = m.user_id
         JOIN channels c ON c.id = m.channel_id
         WHERE ${msgConds.join(" AND ")}
         ORDER BY m.is_pinned DESC, m.created_at DESC
         LIMIT 40`
      )
        .bind(...msgParams)
        .all<Record<string, unknown>>(),
      env.DB.prepare(
        `SELECT f.*, u.name AS uploader_name, c.name AS channel_name
         FROM files f
         LEFT JOIN users u ON u.id = f.user_id
         LEFT JOIN channels c ON c.id = f.channel_id
         ${fileConds.length ? `WHERE ${fileConds.join(" AND ")}` : ""}
         ORDER BY f.created_at DESC
         LIMIT 40`
      )
        .bind(...fileParams)
        .all<FileRecord>(),
    ]);

    return jsonResponse({
      messages: msgRows.results || [],
      files: fileRows.results || [],
    });
  }

  // ---- Tasks ----
  const tasksListMatch = path.match(/^\/api\/channels\/([^/]+)\/tasks$/);
  if (tasksListMatch && method === "GET") {
    const channelId = decodeURIComponent(tasksListMatch[1]);
    const res = await env.DB.prepare(
      `SELECT t.*, u.name AS assignee_name
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.channel_id = ?
       ORDER BY (CASE t.status WHEN 'in_progress' THEN 0 WHEN 'todo' THEN 1 ELSE 2 END), t.created_at DESC`
    )
      .bind(channelId)
      .all<Record<string, unknown>>();
    return jsonResponse({ tasks: res.results || [] });
  }

  if (tasksListMatch && method === "POST") {
    const channelId = decodeURIComponent(tasksListMatch[1]);
    const body = (await request.json().catch(() => ({}))) as {
      title?: string;
      assigneeId?: string | null;
      dueDate?: string | null;
    };
    const title = (body.title || "").trim().slice(0, 200);
    if (!title) return errorResponse("Task title is required.", 400);

    const id = newId("tsk");
    await env.DB.prepare(
      `INSERT INTO tasks (id, channel_id, title, status, assignee_id, due_date, created_by)
       VALUES (?, ?, ?, 'todo', ?, ?, ?)`
    )
      .bind(id, channelId, title, body.assigneeId || null, body.dueDate || null, session.user.id)
      .run();

    const task = await env.DB.prepare(
      `SELECT t.*, u.name AS assignee_name FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id WHERE t.id = ?`
    )
      .bind(id)
      .first();

    broadcastWorkspace(env, ctx, "task:updated", { channelId, task });
    return jsonResponse({ task }, 201);
  }

  const singleTaskMatch = path.match(/^\/api\/tasks\/([^/]+)$/);
  if (singleTaskMatch && method === "PATCH") {
    const taskId = decodeURIComponent(singleTaskMatch[1]);
    const existing = await env.DB.prepare("SELECT channel_id FROM tasks WHERE id = ?")
      .bind(taskId)
      .first<{ channel_id: string }>();
    if (!existing) return errorResponse("Task not found.", 404);

    const body = (await request.json().catch(() => ({}))) as {
      title?: string;
      status?: "todo" | "in_progress" | "done";
      assigneeId?: string | null;
      dueDate?: string | null;
    };

    if (typeof body.title === "string" && body.title.trim()) {
      await env.DB.prepare("UPDATE tasks SET title = ?, updated_at = ? WHERE id = ?")
        .bind(body.title.trim().slice(0, 200), nowSql(), taskId)
        .run();
    }
    if (body.status === "todo" || body.status === "in_progress" || body.status === "done") {
      await env.DB.prepare("UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?")
        .bind(body.status, nowSql(), taskId)
        .run();
    }
    if (body.assigneeId !== undefined) {
      await env.DB.prepare("UPDATE tasks SET assignee_id = ?, updated_at = ? WHERE id = ?")
        .bind(body.assigneeId || null, nowSql(), taskId)
        .run();
    }
    if (body.dueDate !== undefined) {
      await env.DB.prepare("UPDATE tasks SET due_date = ?, updated_at = ? WHERE id = ?")
        .bind(body.dueDate || null, nowSql(), taskId)
        .run();
    }

    const task = await env.DB.prepare(
      `SELECT t.*, u.name AS assignee_name FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id WHERE t.id = ?`
    )
      .bind(taskId)
      .first();

    broadcastWorkspace(env, ctx, "task:updated", { channelId: existing.channel_id, task });
    return jsonResponse({ task });
  }

  if (singleTaskMatch && method === "DELETE") {
    const taskId = decodeURIComponent(singleTaskMatch[1]);
    const existing = await env.DB.prepare("SELECT channel_id FROM tasks WHERE id = ?")
      .bind(taskId)
      .first<{ channel_id: string }>();
    if (!existing) return errorResponse("Task not found.", 404);
    await env.DB.prepare("DELETE FROM tasks WHERE id = ?").bind(taskId).run();
    broadcastWorkspace(env, ctx, "task:updated", { channelId: existing.channel_id, deletedTaskId: taskId });
    return jsonResponse({ ok: true });
  }

  return errorResponse("API endpoint not found.", 404);
}

export default {
  async fetch(request: Request, env: AppEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApiRequest(request, env, ctx);
      } catch (err) {
        logJson("error", "api_unhandled_error", {
          path: url.pathname,
          method: request.method,
          error: err instanceof Error ? err.message : String(err),
        });
        return errorResponse("Internal server error. Please try again.", 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<AppEnv>;
