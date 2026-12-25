import React, { useMemo } from "react";
import { motion } from "framer-motion";
import {
  FolderArchive,
  Hash,
  LogOut,
  MessageCircle,
  Moon,
  Palette,
  Plus,
  Search,
  Settings,
  Sun,
} from "lucide-react";
import type { Channel, OnlineUser, User } from "../lib/api";
import { formatShortTime } from "../lib/api";
import type { ChatInterfaceStyle } from "../lib/appearance";
import { SMOOTH_EASE } from "../lib/motion";
import { Avatar } from "./Avatar";

interface SidebarProps {
  workspaceName: string;
  user: User;
  channels: Channel[];
  activeChannelId: string;
  onlineUsers: OnlineUser[];
  darkMode: boolean;
  connected: boolean;
  interfaceStyle: ChatInterfaceStyle;
  onSelectChannel: (channelId: string) => void;
  onOpenNewChannel: () => void;
  onOpenSearch: () => void;
  onOpenVault: () => void;
  onOpenSettings: () => void;
  onOpenAppearance: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  workspaceName,
  user,
  channels,
  activeChannelId,
  onlineUsers,
  darkMode,
  connected,
  interfaceStyle,
  onSelectChannel,
  onOpenNewChannel,
  onOpenSearch,
  onOpenVault,
  onOpenSettings,
  onOpenAppearance,
  onToggleTheme,
  onLogout,
}) => {
  const [filter, setFilter] = React.useState("");

  const isMessenger = interfaceStyle === "messenger";
  const isWhatsApp = interfaceStyle === "whatsapp";
  const isTelegram = interfaceStyle === "telegram";
  const isInstagram = interfaceStyle === "instagram";
  const isDiscord = interfaceStyle === "discord";

  const filteredChannels = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [channels, filter]);

  const asideClasses = isMessenger
    ? "aura-glass flex h-full w-full flex-col border-r border-[var(--border-color)] transition-colors duration-300 md:w-[320px] md:shrink-0 md:overflow-hidden md:rounded-3xl md:border"
    : isDiscord
      ? "flex h-full w-full flex-col border-r border-black/10 bg-[#f2f3f5] transition-colors duration-300 dark:border-white/5 dark:bg-[#2b2d31] md:w-[252px] md:shrink-0"
      : isWhatsApp
        ? "flex h-full w-full flex-col border-r border-slate-200 bg-white transition-colors duration-300 dark:border-[#222e35] dark:bg-[#111b21] md:w-[340px] md:shrink-0"
        : isInstagram
          ? "flex h-full w-full flex-col border-r border-slate-200 bg-white transition-colors duration-300 dark:border-zinc-800 dark:bg-black md:w-[330px] md:shrink-0"
          : "flex h-full w-full flex-col border-r border-slate-200/80 bg-white transition-colors duration-300 dark:border-[#1f2936] dark:bg-[#17212b] md:w-[320px] md:shrink-0";

  const headerClasses = isWhatsApp
    ? "sticky top-0 z-10 flex items-center justify-between gap-2 bg-[#008069] px-3.5 pb-3 pt-[max(0.875rem,env(safe-area-inset-top))] text-white dark:bg-[#202c33] sm:px-4"
    : isDiscord
      ? "sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-black/10 px-3.5 pb-3 pt-[max(0.875rem,env(safe-area-inset-top))] dark:border-white/5"
      : isInstagram
        ? "sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] dark:border-zinc-900 dark:bg-black"
        : isTelegram
          ? "sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-200/70 bg-white px-3.5 pb-3 pt-[max(0.875rem,env(safe-area-inset-top))] dark:border-[#1f2936] dark:bg-[#17212b]"
          : "sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--border-color)]/60 bg-white/30 px-3.5 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-md dark:bg-slate-900/30 sm:px-4";

  const headerBtnClass = isWhatsApp
    ? "flex h-9 w-9 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15 active:scale-95"
    : "flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--bg-hover)] active:scale-95";

  return (
    <aside className={asideClasses}>
      {/* Top Interface-specific header */}
      <div className={headerClasses}>
        <div className="flex items-center gap-2.5 min-w-0">
          {!isDiscord && !isInstagram && (
            <img src="/icon.svg" alt="Boss Hub" className="h-8 w-8 shrink-0" />
          )}
          <div className="min-w-0">
            <h1
              className={`truncate font-bold tracking-tight ${
                isWhatsApp
                  ? "text-lg text-white"
                  : isDiscord
                    ? "text-[15px] text-[var(--text-primary)]"
                    : isInstagram
                      ? "text-xl text-[var(--text-primary)]"
                      : "text-xl text-[var(--text-primary)]"
              }`}
            >
              {isInstagram ? "Messages" : workspaceName}
            </h1>
            {!isDiscord && (
              <div
                className={`flex items-center gap-1.5 text-[11px] ${
                  isWhatsApp ? "text-white/80" : "text-[var(--text-muted)]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    connected
                      ? isWhatsApp
                        ? "bg-emerald-300"
                        : "bg-emerald-500"
                      : "bg-amber-400 animate-pulse"
                  }`}
                />
                <span>
                  {connected
                    ? isTelegram
                      ? "Updated"
                      : isWhatsApp
                        ? "Online"
                        : "Live sync active"
                    : "Connecting..."}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={onOpenVault}
            title="Central File & PDF Vault"
            className={headerBtnClass}
          >
            <FolderArchive className="h-4 w-4" />
          </button>
          <button
            onClick={onOpenNewChannel}
            title="New Project / Chat"
            className={headerBtnClass}
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            onClick={onOpenAppearance}
            title="Interfaces, Themes & Word Effects"
            className={
              isWhatsApp
                ? headerBtnClass
                : "flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--accent)] transition-all duration-200 hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--accent-soft)] active:scale-95"
            }
          >
            <Palette className="h-4 w-4" />
          </button>
          <button
            onClick={onToggleTheme}
            title={darkMode ? "Light Mode" : "Dark Mode"}
            className={headerBtnClass}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className={`px-3 ${isWhatsApp ? "border-b border-slate-200/70 py-2 dark:border-[#222e35]" : "py-2.5"}`}>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={
                isWhatsApp
                  ? "Search or start new chat"
                  : isDiscord
                    ? "Find channel..."
                    : "Filter projects..."
              }
              className={`w-full py-1.5 pl-9 pr-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition focus:ring-2 focus:ring-[var(--accent)]/40 sm:text-xs ${
                isDiscord
                  ? "rounded-md bg-black/8 dark:bg-[#1e1f22]"
                  : isWhatsApp
                    ? "rounded-lg bg-[#f0f2f5] dark:bg-[#202c33]"
                    : "rounded-full bg-[var(--bg-subtle)]"
              }`}
            />
          </div>
          {!isDiscord && (
            <button
              onClick={onOpenSearch}
              title="Global Search (Ctrl+K)"
              className="shrink-0 rounded-full border border-[var(--border-color)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition-all duration-200 hover:scale-105 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
            >
              ⌘K
            </button>
          )}
        </div>
      </div>

      {/* Online strip (Instagram Story rings / Messenger active strip — hidden in Discord/WhatsApp) */}
      {onlineUsers.length > 0 && !isDiscord && !isWhatsApp && (
        <div className="no-scrollbar flex items-center gap-3 overflow-x-auto px-4 pb-3 pt-1">
          {onlineUsers.map((ou) => (
            <div key={ou.userId} className="flex flex-col items-center gap-1 shrink-0">
              {isInstagram ? (
                <div className="rounded-full bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af] p-[2px]">
                  <div className="rounded-full bg-white p-[2px] dark:bg-black">
                    <Avatar name={ou.name} src={ou.avatarUrl} size="md" online />
                  </div>
                </div>
              ) : (
                <Avatar name={ou.name} src={ou.avatarUrl} size="md" online />
              )}
              <span className="max-w-[56px] truncate text-[11px] text-[var(--text-secondary)]">
                {ou.userId === user.id ? (isInstagram ? "Your note" : "You") : ou.name.split(" ")[0]}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Channel / Project list */}
      <div className={`flex-1 overflow-y-auto pb-3 ${isWhatsApp ? "px-0" : "px-2"}`}>
        <div className={`flex items-center justify-between py-1.5 ${isWhatsApp ? "px-4" : "px-2.5"}`}>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            {isDiscord
              ? "Text Channels"
              : isInstagram
                ? "Messages"
                : isWhatsApp
                  ? "Chats"
                  : "Chats & Projects"}
          </span>
          <button
            onClick={onOpenNewChannel}
            className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
          >
            + New
          </button>
        </div>

        <div className={isWhatsApp ? "divide-y divide-slate-200/70 dark:divide-[#222e35]" : "space-y-0.5"}>
          {filteredChannels.map((ch) => {
            const active = ch.id === activeChannelId;

            if (isDiscord) {
              return (
                <button
                  key={ch.id}
                  onClick={() => onSelectChannel(ch.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[14px] font-medium transition ${
                    active
                      ? "bg-black/10 text-[var(--text-primary)] dark:bg-[#404249] dark:text-white"
                      : "text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:text-[#949ba4] dark:hover:bg-[#35373c] dark:hover:text-[#dbdee1]"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {ch.kind === "dm" ? (
                      <MessageCircle className="h-4 w-4 shrink-0 opacity-75" />
                    ) : (
                      <Hash className="h-4 w-4 shrink-0 opacity-75" />
                    )}
                    <span className="truncate">{ch.slug || ch.name}</span>
                  </span>
                  {ch.unread_count > 0 && (
                    <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                      {ch.unread_count}
                    </span>
                  )}
                </button>
              );
            }

            return (
              <motion.button
                layout="position"
                transition={{ duration: 0.18, ease: SMOOTH_EASE }}
                whileTap={{ scale: 0.99 }}
                key={ch.id}
                onClick={() => onSelectChannel(ch.id)}
                className={`group flex w-full items-center gap-3 text-left transition-colors duration-200 ${
                  isWhatsApp
                    ? `px-4 py-3 ${
                        active
                          ? "bg-[#f0f2f5] dark:bg-[#2a3942]"
                          : "hover:bg-[#f5f6f6] dark:hover:bg-[#202c33]"
                      }`
                    : isTelegram
                      ? `rounded-xl px-2.5 py-2.5 ${
                          active
                            ? "bg-[#2AABEE] text-white"
                            : "hover:bg-slate-100 dark:hover:bg-[#202b36]"
                        }`
                      : isInstagram
                        ? `rounded-xl px-2.5 py-2.5 ${
                            active
                              ? "bg-slate-100 dark:bg-zinc-900"
                              : "hover:bg-slate-50 dark:hover:bg-zinc-900/60"
                          }`
                        : `rounded-xl px-2.5 py-2.5 ${
                            active
                              ? "aura-active-item border border-[var(--border-color)]"
                              : "border border-transparent hover:bg-[var(--bg-hover)]"
                          }`
                }`}
              >
                <div
                  className={`flex shrink-0 items-center justify-center rounded-full text-white shadow-sm ${
                    isTelegram || isWhatsApp ? "h-12 w-12" : "h-11 w-11"
                  }`}
                  style={{ backgroundColor: ch.color || "#0084FF" }}
                >
                  {ch.kind === "dm" ? (
                    <MessageCircle className="h-5 w-5" />
                  ) : (
                    <Hash className="h-5 w-5" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`truncate text-[14px] ${
                        isTelegram && active
                          ? "font-semibold text-white"
                          : ch.unread_count > 0 || active
                            ? "font-semibold text-[var(--text-primary)]"
                            : "font-medium text-[var(--text-primary)]"
                      }`}
                    >
                      {ch.name}
                    </span>
                    <span
                      className={`shrink-0 text-[11px] ${
                        isTelegram && active ? "text-white/85" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {formatShortTime(ch.last_message_at)}
                    </span>
                  </div>

                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <p
                      className={`truncate text-[12px] ${
                        isTelegram && active
                          ? "text-white/90"
                          : ch.unread_count > 0
                            ? "font-medium text-[var(--text-primary)]"
                            : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {ch.last_message_body
                        ? `${ch.last_message_author ? ch.last_message_author.split(" ")[0] + ": " : ""}${ch.last_message_body}`
                        : ch.description || "No messages yet"}
                    </p>

                    <div className="flex items-center gap-1 shrink-0">
                      {ch.file_count > 0 && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            isTelegram && active
                              ? "bg-white/20 text-white"
                              : "bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                          }`}
                        >
                          {ch.file_count}f
                        </span>
                      )}
                      {ch.unread_count > 0 && (
                        <span
                          className={`flex h-4.5 min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                            isWhatsApp ? "bg-[#25d366]" : "bg-[var(--accent)]"
                          }`}
                        >
                          {ch.unread_count}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </motion.button>
            );
          })}

          {filteredChannels.length === 0 && (
            <div className="px-3 py-8 text-center text-xs text-[var(--text-muted)]">
              No matching projects. Click <b>+ New</b> to create one.
            </div>
          )}
        </div>
      </div>

      {/* Bottom current user profile bar */}
      <div
        className={`flex items-center justify-between gap-2 border-t px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] ${
          isDiscord
            ? "border-black/10 bg-[#ebedef] dark:border-white/5 dark:bg-[#232428]"
            : isMessenger
              ? "border-[var(--border-color)] bg-white/25 dark:bg-slate-900/25"
              : "border-slate-200/80 dark:border-white/10"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar name={user.name} src={user.avatar_url} size="sm" online />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {user.name}
            </p>
            <p className="truncate text-[11px] text-[var(--text-muted)]">
              {user.role === "admin" ? "Admin" : "Member"} · {user.email}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={onOpenSettings}
            title="Workspace Settings & Members"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition-all duration-200 hover:scale-105 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            onClick={onLogout}
            title="Logout"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition-all duration-200 hover:scale-105 hover:bg-red-500/12 hover:text-red-500 active:scale-95"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
