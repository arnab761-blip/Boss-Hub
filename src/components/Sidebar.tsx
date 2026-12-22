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

  const filteredChannels = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [channels, filter]);

  return (
    <aside className="aura-glass flex h-full w-full flex-col border-r border-[var(--border-color)] transition-colors duration-300 md:w-[320px] md:shrink-0 md:overflow-hidden md:rounded-3xl md:border">
      {/* Top Messenger-style sticky header */}
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--border-color)]/60 bg-white/30 px-3.5 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-md dark:bg-slate-900/30 sm:px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="/icon.svg" alt="Boss Hub" className="h-8 w-8 shrink-0" />
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold tracking-tight text-[var(--text-primary)]">
              {workspaceName}
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connected ? "bg-emerald-500" : "bg-amber-500 animate-pulse"
                }`}
              />
              <span>{connected ? "Live sync active" : "Connecting..."}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={onOpenVault}
            title="Central File & PDF Vault"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--bg-hover)] active:scale-95"
          >
            <FolderArchive className="h-4 w-4" />
          </button>
          <button
            onClick={onOpenNewChannel}
            title="New Project / Chat"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--bg-hover)] active:scale-95"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            onClick={onOpenAppearance}
            title="Interfaces, Themes & Word Effects"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--accent)] transition-all duration-200 hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--accent-soft)] active:scale-95"
          >
            <Palette className="h-4 w-4" />
          </button>
          <button
            onClick={onToggleTheme}
            title={darkMode ? "Light Mode" : "Dark Mode"}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--bg-hover)] active:scale-95"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="px-3 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter projects..."
              className="w-full rounded-full bg-[var(--bg-subtle)] py-2 pl-9 pr-3 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition focus:ring-2 focus:ring-[var(--accent)]/40 sm:text-sm"
            />
          </div>
          <button
            onClick={onOpenSearch}
            title="Global Search (Ctrl+K)"
            className="shrink-0 rounded-full border border-[var(--border-color)] bg-[var(--bg-subtle)] px-2.5 py-2 text-[11px] font-medium text-[var(--text-secondary)] transition-all duration-200 hover:scale-105 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
          >
            ⌘K
          </button>
        </div>
      </div>

      {/* Online strip (Messenger-style active users) */}
      {onlineUsers.length > 0 && (
        <div className="no-scrollbar flex items-center gap-3 overflow-x-auto px-4 pb-3 pt-1">
          {onlineUsers.map((ou) => (
            <div key={ou.userId} className="flex flex-col items-center gap-1 shrink-0">
              <Avatar name={ou.name} src={ou.avatarUrl} size="md" online />
              <span className="max-w-[54px] truncate text-[11px] text-[var(--text-secondary)]">
                {ou.userId === user.id ? "You" : ou.name.split(" ")[0]}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Channel / Project list */}
      <div className="flex-1 overflow-y-auto px-2 pb-3">
        <div className="flex items-center justify-between px-2.5 py-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Chats &amp; Projects
          </span>
          <button
            onClick={onOpenNewChannel}
            className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
          >
            + New
          </button>
        </div>

        <div className="space-y-0.5">
          {filteredChannels.map((ch) => {
            const active = ch.id === activeChannelId;
            return (
              <motion.button
                layout="position"
                transition={{ duration: 0.18, ease: SMOOTH_EASE }}
                whileHover={{ x: 2 }}
                whileTap={{ scale: 0.985 }}
                key={ch.id}
                onClick={() => onSelectChannel(ch.id)}
                className={`group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors duration-200 ${
                  active
                    ? "aura-active-item border border-[var(--border-color)]"
                    : "border border-transparent hover:bg-[var(--bg-hover)]"
                }`}
              >
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white shadow-sm"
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
                        ch.unread_count > 0 || active
                          ? "font-semibold text-[var(--text-primary)]"
                          : "font-medium text-[var(--text-primary)]"
                      }`}
                    >
                      {ch.name}
                    </span>
                    <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                      {formatShortTime(ch.last_message_at)}
                    </span>
                  </div>

                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <p
                      className={`truncate text-[12px] ${
                        ch.unread_count > 0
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
                        <span className="rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                          {ch.file_count}f
                        </span>
                      )}
                      {ch.unread_count > 0 && (
                        <span className="flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-white">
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
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-color)] bg-white/25 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] dark:bg-slate-900/25">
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
