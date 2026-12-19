import type { AppEnv, AuthUser, SessionContext, UserRole } from "./types";
import { errorResponse, jsonResponse, logJson, newId, nowSql } from "./types";

const SESSION_COOKIE_NAME = "bh_session";
const SESSION_TTL_DAYS = 30;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function randomToken(byteLength = 32): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return toBase64Url(buf);
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function pkceChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return toBase64Url(new Uint8Array(digest));
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

export function isDevLoginAllowed(request: Request, env: AppEnv): boolean {
  const url = new URL(request.url);
  return env.ENABLE_DEV_LOGIN === "true" && isLocalHostname(url.hostname);
}

export function isGoogleConfigured(env: AppEnv): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());
}

export function getAdminEmails(env: AppEnv): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

function buildSessionCookie(token: string, request: Request, maxAgeSeconds: number): string {
  const isHttps = new URL(request.url).protocol === "https:";
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export async function createSession(
  env: AppEnv,
  request: Request,
  userId: string
): Promise<{ cookie: string; tokenHash: string; expiresAt: string }> {
  const rawToken = randomToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const expiresDate = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const expiresAt = expiresDate.toISOString();
  const userAgent = (request.headers.get("User-Agent") || "Unknown device").slice(0, 220);

  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, user_id, user_agent, expires_at) VALUES (?, ?, ?, ?)"
  )
    .bind(tokenHash, userId, userAgent, expiresAt)
    .run();

  await env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?")
    .bind(nowSql(), userId)
    .run();

  return {
    cookie: buildSessionCookie(rawToken, request, SESSION_TTL_DAYS * 24 * 60 * 60),
    tokenHash,
    expiresAt,
  };
}

export async function getSession(request: Request, env: AppEnv): Promise<SessionContext | null> {
  const cookies = parseCookies(request.headers.get("Cookie"));
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const row = await env.DB.prepare(
    `SELECT
       s.token_hash,
       s.expires_at,
       u.id, u.email, u.name, u.avatar_url, u.role, u.status, u.last_seen_at, u.created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`
  )
    .bind(tokenHash)
    .first<AuthUser & { token_hash: string; expires_at: string }>();

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  if (row.status !== "active") {
    return null;
  }

  return {
    tokenHash: row.token_hash,
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      avatar_url: row.avatar_url,
      role: row.role,
      status: row.status,
      last_seen_at: row.last_seen_at,
      created_at: row.created_at,
    },
  };
}

export async function resolveOrCreateUser(
  env: AppEnv,
  profile: { email: string; name: string; avatarUrl: string | null; googleSub: string | null }
): Promise<{ user: AuthUser } | { error: string; status: number }> {
  const email = profile.email.trim().toLowerCase();
  const adminEmails = getAdminEmails(env);

  const existing = await env.DB.prepare(
    "SELECT id, email, name, avatar_url, role, status, last_seen_at, created_at FROM users WHERE LOWER(email) = ?"
  )
    .bind(email)
    .first<AuthUser>();

  if (existing) {
    if (existing.status !== "active") {
      return { error: "এই অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে। অ্যাডমিনের সাথে যোগাযোগ করুন।", status: 403 };
    }
    const nextRole: UserRole = adminEmails.has(email) ? "admin" : existing.role;
    await env.DB.prepare(
      `UPDATE users
       SET name = ?, avatar_url = COALESCE(?, avatar_url), google_sub = COALESCE(?, google_sub), role = ?, last_seen_at = ?
       WHERE id = ?`
    )
      .bind(profile.name || existing.name, profile.avatarUrl, profile.googleSub, nextRole, nowSql(), existing.id)
      .run();

    const updated = await env.DB.prepare(
      "SELECT id, email, name, avatar_url, role, status, last_seen_at, created_at FROM users WHERE id = ?"
    )
      .bind(existing.id)
      .first<AuthUser>();

    return { user: updated! };
  }

  // Check allowlist / public signup setting
  const settings = await env.DB.prepare(
    "SELECT allow_public_signup FROM workspace_settings WHERE id = 1"
  ).first<{ allow_public_signup: number }>();

  const allowEntry = await env.DB.prepare(
    "SELECT email, role, display_name FROM allowed_emails WHERE LOWER(email) = ?"
  )
    .bind(email)
    .first<{ email: string; role: UserRole; display_name: string | null }>();

  const isConfiguredAdmin = adminEmails.has(email);
  const publicSignupEnabled = Boolean(settings?.allow_public_signup);

  if (!isConfiguredAdmin && !allowEntry && !publicSignupEnabled) {
    return {
      error: `দুঃখিত, ${email} এখনো এই প্রাইভেট ওয়ার্কস্পেসে অনুমোদিত নয়। অ্যাডমিনকে Settings → Members থেকে ইমেইলটি অ্যাড করতে বলুন।`,
      status: 403,
    };
  }

  const role: UserRole = isConfiguredAdmin ? "admin" : allowEntry?.role ?? "member";
  const userId = newId("usr");
  const displayName = profile.name || allowEntry?.display_name || email.split("@")[0];

  await env.DB.prepare(
    `INSERT INTO users (id, google_sub, email, name, avatar_url, role, status, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`
  )
    .bind(userId, profile.googleSub, email, displayName, profile.avatarUrl, role, nowSql())
    .run();

  if (isConfiguredAdmin && !allowEntry) {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO allowed_emails (email, role, display_name, added_by) VALUES (?, 'admin', ?, 'system')"
    )
      .bind(email, displayName)
      .run();
  }

  const created = await env.DB.prepare(
    "SELECT id, email, name, avatar_url, role, status, last_seen_at, created_at FROM users WHERE id = ?"
  )
    .bind(userId)
    .first<AuthUser>();

  return { user: created! };
}

export async function handleAuthStatus(request: Request, env: AppEnv): Promise<Response> {
  const url = new URL(request.url);
  const settings = await env.DB.prepare(
    "SELECT workspace_name, allow_public_signup FROM workspace_settings WHERE id = 1"
  ).first<{ workspace_name: string; allow_public_signup: number }>();

  return jsonResponse({
    googleConfigured: isGoogleConfigured(env),
    devLoginEnabled: isDevLoginAllowed(request, env),
    workspaceName: settings?.workspace_name || env.WORKSPACE_NAME || "Boss Hub",
    allowPublicSignup: Boolean(settings?.allow_public_signup),
    callbackUrl: `${url.origin}/api/auth/google/callback`,
    r2Enabled: Boolean(env.FILES),
  });
}

export async function handleGoogleStart(request: Request, env: AppEnv): Promise<Response> {
  if (!isGoogleConfigured(env)) {
    const url = new URL(request.url);
    return Response.redirect(`${url.origin}/?auth_error=google_not_configured`, 302);
  }

  const url = new URL(request.url);
  const state = randomToken(24);
  const codeVerifier = randomToken(32);
  const codeChallenge = await pkceChallenge(codeVerifier);
  const redirectTo = url.searchParams.get("next")?.startsWith("/") ? url.searchParams.get("next")! : "/";

  // Clean up expired oauth states opportunistically
  await env.DB.prepare("DELETE FROM oauth_states WHERE created_at < ?")
    .bind(Date.now() - OAUTH_STATE_TTL_MS)
    .run();

  await env.DB.prepare(
    "INSERT INTO oauth_states (state, code_verifier, redirect_to, created_at) VALUES (?, ?, ?, ?)"
  )
    .bind(state, codeVerifier, redirectTo, Date.now())
    .run();

  const callbackUrl = `${url.origin}/api/auth/google/callback`;
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID!);
  authUrl.searchParams.set("redirect_uri", callbackUrl);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  return Response.redirect(authUrl.toString(), 302);
}

export async function handleGoogleCallback(request: Request, env: AppEnv): Promise<Response> {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthErr = url.searchParams.get("error");

  if (oauthErr) {
    return Response.redirect(`${origin}/?auth_error=${encodeURIComponent(oauthErr)}`, 302);
  }
  if (!code || !state || !isGoogleConfigured(env)) {
    return Response.redirect(`${origin}/?auth_error=invalid_callback`, 302);
  }

  const stored = await env.DB.prepare(
    "SELECT state, code_verifier, redirect_to, created_at FROM oauth_states WHERE state = ?"
  )
    .bind(state)
    .first<{ state: string; code_verifier: string; redirect_to: string; created_at: number }>();

  await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();

  if (!stored || Date.now() - stored.created_at > OAUTH_STATE_TTL_MS) {
    return Response.redirect(`${origin}/?auth_error=state_expired`, 302);
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      code,
      code_verifier: stored.code_verifier,
      grant_type: "authorization_code",
      redirect_uri: `${origin}/api/auth/google/callback`,
    }),
  });

  if (!tokenRes.ok) {
    logJson("error", "google_token_exchange_failed", { status: tokenRes.status });
    return Response.redirect(`${origin}/?auth_error=token_exchange_failed`, 302);
  }

  const tokens = (await tokenRes.json()) as { access_token?: string };
  if (!tokens.access_token) {
    return Response.redirect(`${origin}/?auth_error=missing_access_token`, 302);
  }

  const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });

  if (!profileRes.ok) {
    logJson("error", "google_userinfo_failed", { status: profileRes.status });
    return Response.redirect(`${origin}/?auth_error=userinfo_failed`, 302);
  }

  const profile = (await profileRes.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };

  if (!profile.email || !profile.email_verified) {
    return Response.redirect(`${origin}/?auth_error=email_not_verified`, 302);
  }

  const resolved = await resolveOrCreateUser(env, {
    email: profile.email,
    name: profile.name || profile.email.split("@")[0],
    avatarUrl: profile.picture || null,
    googleSub: profile.sub || null,
  });

  if ("error" in resolved) {
    return Response.redirect(`${origin}/?auth_error=not_allowed&email=${encodeURIComponent(profile.email)}`, 302);
  }

  const session = await createSession(env, request, resolved.user.id);
  const safeRedirect = stored.redirect_to.startsWith("/") ? stored.redirect_to : "/";

  return new Response(null, {
    status: 302,
    headers: {
      Location: `${origin}${safeRedirect}`,
      "Set-Cookie": session.cookie,
    },
  });
}

export async function handleDevLogin(request: Request, env: AppEnv): Promise<Response> {
  if (!isDevLoginAllowed(request, env)) {
    return errorResponse("Local dev login is disabled.", 403);
  }

  const body = (await request.json().catch(() => ({}))) as { email?: string; name?: string; role?: UserRole };
  const email = (body.email || "arnab.rts761@gmail.com").trim().toLowerCase();
  const name = (body.name || (email.includes("rafi") ? "Rafi Boss" : "Arnab")).trim();

  if (!email.includes("@")) {
    return errorResponse("Valid email required.", 400);
  }

  // Ensure invited locally when using dev preview switcher for Boss/Arnab
  await env.DB.prepare(
    "INSERT OR IGNORE INTO allowed_emails (email, role, display_name, added_by) VALUES (?, ?, ?, 'local-dev')"
  )
    .bind(email, body.role === "admin" ? "admin" : "member", name)
    .run();

  const resolved = await resolveOrCreateUser(env, {
    email,
    name,
    avatarUrl: null,
    googleSub: `dev:${email}`,
  });

  if ("error" in resolved) {
    return errorResponse(resolved.error, resolved.status);
  }

  const session = await createSession(env, request, resolved.user.id);
  return jsonResponse({ user: resolved.user }, 200, { "Set-Cookie": session.cookie });
}

export async function handleLogout(request: Request, env: AppEnv): Promise<Response> {
  const session = await getSession(request, env);
  if (session) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(session.tokenHash).run();
  }
  return jsonResponse({ ok: true }, 200, { "Set-Cookie": buildSessionCookie("", request, 0) });
}

export async function handleLogoutAll(request: Request, env: AppEnv, session: SessionContext): Promise<Response> {
  await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(session.user.id).run();
  return jsonResponse({ ok: true }, 200, { "Set-Cookie": buildSessionCookie("", request, 0) });
}
