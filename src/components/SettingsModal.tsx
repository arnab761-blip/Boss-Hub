import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Check,
  Copy,
  Globe,
  LogOut,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import type { AllowedEmail, AuthStatus, SessionItem, User, WorkspaceInfo } from "../lib/api";
import { api, formatFullDateTime } from "../lib/api";
import { MODAL_BACKDROP, MODAL_CARD } from "../lib/motion";
import { Avatar } from "./Avatar";

interface SettingsModalProps {
  user: User;
  workspace: WorkspaceInfo;
  authStatus: AuthStatus | null;
  members: User[];
  onClose: () => void;
  onRefreshMembers: () => Promise<void>;
  onWorkspaceUpdated: (next: { name: string; allowPublicSignup: boolean }) => void;
  onLoggedOut: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  user,
  workspace,
  authStatus,
  members,
  onClose,
  onRefreshMembers,
  onWorkspaceUpdated,
  onLoggedOut,
}) => {
  const [allowedEmails, setAllowedEmails] = useState<AllowedEmail[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<"member" | "admin">("member");
  const [wsName, setWsName] = useState(workspace.name);
  const [allowPublic, setAllowPublic] = useState(workspace.allowPublicSignup);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const isAdmin = user.role === "admin";

  async function loadDetails() {
    const [mRes, sRes] = await Promise.all([
      api<{ members: User[]; allowedEmails: AllowedEmail[] }>("/api/members"),
      api<{ sessions: SessionItem[] }>("/api/auth/sessions"),
    ]);
    setAllowedEmails(mRes.allowedEmails || []);
    setSessions(sRes.sessions || []);
  }

  useEffect(() => {
    loadDetails().catch(() => {});
  }, []);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      await api("/api/members/allow", {
        method: "POST",
        body: JSON.stringify({
          email: newEmail.trim(),
          displayName: newName.trim() || undefined,
          role: newRole,
        }),
      });
      setNewEmail("");
      setNewName("");
      setNotice("Member Gmail added to invite allowlist!");
      await loadDetails();
      await onRefreshMembers();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not add member.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveAllowed(email: string) {
    setBusy(true);
    try {
      await api(`/api/members/allow/${encodeURIComponent(email)}`, { method: "DELETE" });
      await loadDetails();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleRole(m: User) {
    const nextRole = m.role === "admin" ? "member" : "admin";
    await api(`/api/members/${m.id}`, {
      method: "PATCH",
      body: JSON.stringify({ role: nextRole }),
    });
    await onRefreshMembers();
  }

  async function handleSaveWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const updated = await api<{ name: string; allowPublicSignup: boolean }>(
        "/api/workspace/settings",
        {
          method: "PATCH",
          body: JSON.stringify({
            workspaceName: wsName.trim() || "Boss Hub",
            allowPublicSignup: allowPublic,
          }),
        }
      );
      onWorkspaceUpdated(updated);
      setNotice("Workspace settings saved.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogoutAll() {
    await api("/api/auth/logout-all", { method: "POST" });
    onLoggedOut();
  }

  function copyCallback() {
    if (!authStatus?.callbackUrl) return;
    navigator.clipboard.writeText(authStatus.callbackUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <motion.div
      {...MODAL_BACKDROP}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <motion.div
        {...MODAL_CARD}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] shadow-2xl sm:max-h-[88dvh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-panel)]/90 px-5 py-4 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Workspace Settings &amp; Team Access
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Manage members, Google OAuth, future global signup &amp; sessions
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

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {notice && (
            <div className="rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent)]">
              {notice}
            </div>
          )}

          {/* Workspace general & Global launch toggle */}
          {isAdmin && (
            <form
              onSubmit={handleSaveWorkspace}
              className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4"
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <Globe className="h-3.5 w-3.5" /> Workspace &amp; Launch Mode
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Workspace Name
                </label>
                <input
                  type="text"
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel)] px-3.5 py-2.5">
                <div>
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Allow Public Google Signup (Global Launch Mode)
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Off = only invited Gmail addresses can sign in (recommended for you &amp; Rafi Boss).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={allowPublic}
                  onChange={(e) => setAllowPublic(e.target.checked)}
                  className="h-4 w-4 accent-[#0084FF]"
                />
              </label>

              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                Save Workspace Settings
              </button>
            </form>
          )}

          {/* Invite member allowlist */}
          {isAdmin && (
            <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <UserPlus className="h-3.5 w-3.5" /> Invite Team Members (Google Allowlist)
              </div>

              <form onSubmit={handleInvite} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="rafi.boss@gmail.com"
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel)] px-3 py-2.5 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:col-span-5 sm:py-2 sm:text-xs"
                />
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Name (optional)"
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel)] px-3 py-2.5 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:col-span-3 sm:py-2 sm:text-xs"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "member" | "admin")}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel)] px-2.5 py-2.5 text-[16px] text-[var(--text-primary)] outline-none sm:col-span-2 sm:py-2 sm:text-xs"
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 sm:col-span-2 sm:min-h-0"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </form>

              <div className="space-y-1.5">
                {allowedEmails.map((ae) => (
                  <div
                    key={ae.email}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-panel)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[var(--text-primary)]">{ae.email}</span>
                      {ae.display_name && (
                        <span className="ml-2 text-[var(--text-muted)]">({ae.display_name})</span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                        {ae.role}
                      </span>
                      {ae.email.toLowerCase() !== user.email.toLowerCase() && (
                        <button
                          onClick={() => handleRemoveAllowed(ae.email)}
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-red-500/12 hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Active registered members */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Registered Members ({members.length})
            </h3>
            <div className="space-y-1.5">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={m.name} src={m.avatar_url} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {m.name}
                      </p>
                      <p className="truncate text-[10px] text-[var(--text-muted)]">{m.email}</p>
                    </div>
                  </div>
                  {isAdmin && m.id !== user.id ? (
                    <button
                      onClick={() => handleToggleRole(m)}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-panel)] px-2.5 py-1 text-[10px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      {m.role} (switch)
                    </button>
                  ) : (
                    <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                      {m.role}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Google OAuth status */}
          {authStatus && (
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4 text-xs">
              <p className="font-bold text-[var(--text-primary)]">
                Google OAuth Status:{" "}
                <span
                  className={
                    authStatus.googleConfigured ? "text-emerald-500" : "text-amber-500"
                  }
                >
                  {authStatus.googleConfigured ? "Connected" : "Needs Credentials"}
                </span>
              </p>
              <p className="mt-1 text-[var(--text-muted)]">
                Callback URI for Google Cloud Console:
              </p>
              <div className="mt-1.5 flex items-center gap-2 rounded-lg bg-[var(--bg-panel)] px-2.5 py-1.5">
                <code className="flex-1 truncate font-mono text-[11px]">
                  {authStatus.callbackUrl}
                </code>
                <button
                  onClick={copyCallback}
                  className="shrink-0 rounded p-1 hover:bg-[var(--bg-hover)]"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                File storage backend:{" "}
                <b className="text-[var(--text-primary)]">
                  {workspace.storageBackend === "r2" || workspace.r2Enabled
                    ? "Cloudflare R2 (up to 25 MB/file)"
                    : workspace.storageBackend === "telegram" || workspace.telegramEnabled
                      ? "Private Telegram Channel (up to 19 MB/file)"
                      : "Cloudflare D1 Blob Storage (up to 8 MB/file — add TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID or enable R2)"}
                </b>
              </p>
            </div>
          )}

          {/* Sessions & Logout all */}
          <div className="space-y-2.5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Active Devices ({sessions.length})
              </h3>
              <button
                onClick={handleLogoutAll}
                className="inline-flex items-center gap-1 rounded-lg bg-red-500/12 px-2.5 py-1 text-[11px] font-semibold text-red-500 hover:bg-red-500/20"
              >
                <LogOut className="h-3 w-3" /> Logout All Devices
              </button>
            </div>
            <div className="space-y-1.5">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-panel)] px-3 py-2 text-[11px]"
                >
                  <span className="truncate text-[var(--text-primary)]">{s.user_agent}</span>
                  <div className="flex shrink-0 items-center gap-2 text-[var(--text-muted)]">
                    <span>{formatFullDateTime(s.created_at)}</span>
                    {s.is_current && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-600 dark:text-emerald-400">
                        This device
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
