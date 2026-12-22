import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Copy,
  Globe,
  LogOut,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import type { AllowedEmail, AuthStatus, SessionItem, User, WorkspaceInfo } from "../lib/api";
import { api, formatFullDateTime } from "../lib/api";
import type {
  ChatInterfaceStyle,
  ColorThemePreset,
  WordEffectRule,
} from "../lib/appearance";
import {
  COLOR_THEMES,
  DEFAULT_WORD_EFFECTS,
  INTERFACE_STYLES,
  SUGGESTED_EMOJIS,
} from "../lib/appearance";
import { MODAL_BACKDROP, MODAL_CARD, TAB_CONTENT } from "../lib/motion";
import { Avatar } from "./Avatar";

export type SettingsTab = "appearance" | "effects" | "team";

interface SettingsModalProps {
  initialTab?: SettingsTab;
  user: User;
  workspace: WorkspaceInfo;
  authStatus: AuthStatus | null;
  members: User[];
  darkMode: boolean;
  interfaceStyle: ChatInterfaceStyle;
  themePreset: ColorThemePreset;
  wordEffects: WordEffectRule[];
  wordEffectsEnabled: boolean;
  onToggleDarkMode: () => void;
  onChangeInterface: (style: ChatInterfaceStyle) => void;
  onChangeThemePreset: (preset: ColorThemePreset) => void;
  onChangeWordEffects: (rules: WordEffectRule[]) => void;
  onToggleWordEffectsEnabled: (enabled: boolean) => void;
  onPreviewWordEffect: (emoji: string, word?: string) => void;
  onClose: () => void;
  onRefreshMembers: () => Promise<void>;
  onWorkspaceUpdated: (next: { name: string; allowPublicSignup: boolean }) => void;
  onLoggedOut: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab = "appearance",
  user,
  workspace,
  authStatus,
  members,
  darkMode,
  interfaceStyle,
  themePreset,
  wordEffects,
  wordEffectsEnabled,
  onToggleDarkMode,
  onChangeInterface,
  onChangeThemePreset,
  onChangeWordEffects,
  onToggleWordEffectsEnabled,
  onPreviewWordEffect,
  onClose,
  onRefreshMembers,
  onWorkspaceUpdated,
  onLoggedOut,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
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

  // Word effects form state
  const [newWord, setNewWord] = useState("");
  const [newEmoji, setNewEmoji] = useState("🎉");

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

  function handleAddWordEffect(e: React.FormEvent) {
    e.preventDefault();
    const cleanWord = newWord.trim();
    const cleanEmoji = newEmoji.trim();
    if (!cleanWord || !cleanEmoji) return;
    const exists = wordEffects.some(
      (r) => r.word.toLowerCase() === cleanWord.toLowerCase()
    );
    const nextRules = exists
      ? wordEffects.map((r) =>
          r.word.toLowerCase() === cleanWord.toLowerCase()
            ? { ...r, emoji: cleanEmoji }
            : r
        )
      : [
          {
            id: `we_${Date.now().toString(36)}`,
            word: cleanWord,
            emoji: cleanEmoji,
          },
          ...wordEffects,
        ];
    onChangeWordEffects(nextRules);
    onPreviewWordEffect(cleanEmoji, cleanWord);
    setNewWord("");
    setNotice(`Word effect saved: "${cleanWord}" → ${cleanEmoji}`);
  }

  function handleDeleteWordEffect(id: string) {
    onChangeWordEffects(wordEffects.filter((r) => r.id !== id));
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
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-panel-solid)]/95 px-5 py-4 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Settings &amp; Customization
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Interfaces, themes, word effects &amp; team access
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

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] p-2">
          {[
            { id: "appearance" as const, label: "Style & Themes", icon: Palette },
            { id: "effects" as const, label: "Word Effects", icon: Sparkles },
            { id: "team" as const, label: "Team & Access", icon: Shield },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setTab(item.id);
                  setNotice(null);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all duration-200 ${
                  active
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {notice && (
            <div className="mb-4 rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent)]">
              {notice}
            </div>
          )}

          <AnimatePresence mode="wait">
            {/* TAB 1: APPEARANCE (5 Chat Interfaces + 6 Color Themes + Light/Dark) */}
            {tab === "appearance" && (
              <motion.div key="tab-appearance" {...TAB_CONTENT} className="space-y-6">
                {/* Light / Dark quick switch */}
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-3.5">
                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      Display Mode
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Works smoothly with every interface and theme below
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleDarkMode}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-sm transition hover:scale-105 active:scale-95"
                  >
                    {darkMode ? (
                      <>
                        <Sun className="h-4 w-4 text-amber-400" /> Switch to Light
                      </>
                    ) : (
                      <>
                        <Moon className="h-4 w-4 text-indigo-500" /> Switch to Dark
                      </>
                    )}
                  </button>
                </div>

                {/* 1-click Chat Interfaces */}
                <div className="space-y-2.5">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      Chat Interface (1-Click Switch)
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Choose how Boss Hub looks &amp; feels — Messenger, Telegram, WhatsApp, Instagram, or Discord.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {INTERFACE_STYLES.map((style) => {
                      const active = interfaceStyle === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => onChangeInterface(style.id)}
                          className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 hover:-translate-y-0.5 ${
                            active
                              ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/30 shadow-md"
                              : "border-[var(--border-color)] bg-[var(--bg-subtle)] hover:border-[var(--accent)]/50"
                          }`}
                        >
                          {/* Mini chat preview */}
                          <div
                            className="flex h-16 flex-col justify-center gap-1.5 px-3 py-2"
                            style={{ background: style.previewBg }}
                          >
                            {style.id === "discord" ? (
                              <>
                                <div className="flex items-center gap-1.5">
                                  <span className="h-3.5 w-3.5 rounded-full bg-indigo-400" />
                                  <span className="h-2 w-16 rounded-full bg-white/75" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="h-3.5 w-3.5 rounded-full bg-emerald-400" />
                                  <span className="h-2 w-24 rounded-full bg-white/55" />
                                </div>
                              </>
                            ) : (
                              <>
                                <div
                                  className="h-4 w-20 self-start rounded-full shadow-xs"
                                  style={{ background: style.previewBubbleOther }}
                                />
                                <div
                                  className="h-4 w-24 self-end rounded-full shadow-xs"
                                  style={{ background: style.previewBubbleSelf }}
                                />
                              </>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 bg-[var(--bg-panel-solid)] px-3 py-2.5">
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: style.accentHex }}
                                />
                                {style.name}
                              </p>
                              <p className="truncate text-[10px] text-[var(--text-muted)]">
                                {style.tagline}
                              </p>
                            </div>
                            {active && (
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 6 Attractive Color Themes */}
                <div className="space-y-2.5">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      Color Themes
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Mix &amp; match any ambient aura palette with any interface above.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {COLOR_THEMES.map((theme) => {
                      const active = themePreset === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => onChangeThemePreset(theme.id)}
                          className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 hover:-translate-y-0.5 ${
                            active
                              ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/30 shadow-md"
                              : "border-[var(--border-color)] hover:border-[var(--accent)]/50"
                          }`}
                        >
                          <div
                            className="relative h-12 w-full"
                            style={{ background: theme.swatch }}
                          >
                            {active && (
                              <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-white text-slate-900 shadow-sm">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                          <div className="bg-[var(--bg-panel-solid)] px-2.5 py-2">
                            <p className="text-xs font-bold text-[var(--text-primary)]">
                              {theme.name}
                            </p>
                            <p className="truncate text-[10px] text-[var(--text-muted)]">
                              {theme.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {/* TAB 2: WORD EFFECTS (Messenger-style Keyword → Emoji Burst) */}
            {tab === "effects" && (
              <motion.div key="tab-effects" {...TAB_CONTENT} className="space-y-5">
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4">
                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      Enable Chat Word Effects
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      When anyone sends a trigger word (e.g. &ldquo;congrats&rdquo;, &ldquo;boss&rdquo;, &ldquo;কোপ&rdquo;), emojis burst across the chat!
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={wordEffectsEnabled}
                    onChange={(e) => onToggleWordEffectsEnabled(e.target.checked)}
                    className="h-4.5 w-4.5 accent-[#2563eb]"
                  />
                </label>

                {/* Add custom word effect */}
                <form
                  onSubmit={handleAddWordEffect}
                  className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-4"
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Add Custom Word Effect
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      required
                      value={newWord}
                      onChange={(e) => setNewWord(e.target.value)}
                      placeholder="Word or phrase (e.g. joss, সেরা)"
                      className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] px-3 py-2 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={newEmoji}
                      onChange={(e) => setNewEmoji(e.target.value)}
                      placeholder="Emoji"
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] px-3 py-2 text-center text-lg outline-none focus:border-[var(--accent)] sm:w-20"
                    />
                    <button
                      type="submit"
                      className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)] active:scale-95 sm:min-h-0"
                    >
                      <Plus className="h-3.5 w-3.5" /> Save
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SUGGESTED_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setNewEmoji(em)}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg text-base transition hover:scale-110 ${
                          newEmoji === em
                            ? "bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]"
                            : "bg-[var(--bg-panel-solid)] hover:bg-[var(--bg-hover)]"
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </form>

                {/* Active word effects list */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      Active Word Effects ({wordEffects.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeWordEffects(DEFAULT_WORD_EFFECTS);
                        setNotice("Default word effects restored.");
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--accent)]"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset Defaults
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {wordEffects.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] px-3 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xl">{rule.emoji}</span>
                          <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                            {rule.word}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onPreviewWordEffect(rule.emoji, rule.word)}
                            className="rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--accent)] transition hover:scale-105"
                          >
                            Test ✨
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteWordEffect(rule.id)}
                            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-red-500/12 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* TAB 3: TEAM, WORKSPACE & SECURITY */}
            {tab === "team" && (
              <motion.div key="tab-team" {...TAB_CONTENT} className="space-y-5">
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
                        className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] px-3.5 py-2.5">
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
                        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] px-3 py-2.5 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:col-span-5 sm:py-2 sm:text-xs"
                      />
                      <input
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="Name (optional)"
                        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] px-3 py-2.5 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:col-span-3 sm:py-2 sm:text-xs"
                      />
                      <select
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value as "member" | "admin")}
                        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] px-2.5 py-2.5 text-[16px] text-[var(--text-primary)] outline-none sm:col-span-2 sm:py-2 sm:text-xs"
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
                          className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-panel-solid)] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-[var(--text-primary)]">
                              {ae.email}
                            </span>
                            {ae.display_name && (
                              <span className="ml-2 text-[var(--text-muted)]">
                                ({ae.display_name})
                              </span>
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
                            <p className="truncate text-[10px] text-[var(--text-muted)]">
                              {m.email}
                            </p>
                          </div>
                        </div>
                        {isAdmin && m.id !== user.id ? (
                          <button
                            onClick={() => handleToggleRole(m)}
                            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-panel-solid)] px-2.5 py-1 text-[10px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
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
                    <div className="mt-1.5 flex items-center gap-2 rounded-lg bg-[var(--bg-panel-solid)] px-2.5 py-1.5">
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
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-panel-solid)] px-3 py-2 text-[11px]"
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
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  );
};
