import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ChatPane } from "./components/ChatPane";
import { LoginScreen } from "./components/LoginScreen";
import { NewChannelModal } from "./components/NewChannelModal";
import type { RightTab } from "./components/RightPanel";
import { RightPanel } from "./components/RightPanel";
import type { SettingsTab } from "./components/SettingsModal";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { FilePreviewModal, VaultModal } from "./components/VaultModal";
import type { WordEffectBurst } from "./components/WordEffectOverlay";
import { WordEffectOverlay } from "./components/WordEffectOverlay";
import type {
  AuthStatus,
  Channel,
  FileItem,
  Message,
  OnlineUser,
  SourceTag,
  TaskItem,
  User,
  WorkspaceInfo,
} from "./lib/api";
import { api, uploadWithProgress } from "./lib/api";
import type {
  ChatInterfaceStyle,
  ColorThemePreset,
  WordEffectRule,
} from "./lib/appearance";
import {
  loadColorTheme,
  loadInterfaceStyle,
  loadWordEffects,
  loadWordEffectsEnabled,
  matchWordEffect,
  saveColorTheme,
  saveInterfaceStyle,
  saveWordEffects,
  saveWordEffectsEnabled,
} from "./lib/appearance";
import { MODAL_BACKDROP, PAGE_TRANSITION, SMOOTH_EASE } from "./lib/motion";

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("boss-hub-theme");
      if (saved === "dark") return true;
      if (saved === "light") return false;
      return window.matchMedia("(prefers-color-scheme: dark)").matches;
    } catch {
      return false;
    }
  });
  const [interfaceStyle, setInterfaceStyle] = useState<ChatInterfaceStyle>(loadInterfaceStyle);
  const [themePreset, setThemePreset] = useState<ColorThemePreset>(loadColorTheme);
  const [wordEffects, setWordEffects] = useState<WordEffectRule[]>(loadWordEffects);
  const [wordEffectsEnabled, setWordEffectsEnabled] = useState<boolean>(loadWordEffectsEnabled);
  const [effectBurst, setEffectBurst] = useState<WordEffectBurst | null>(null);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>("appearance");

  const wordEffectsRef = useRef({ rules: wordEffects, enabled: wordEffectsEnabled });
  wordEffectsRef.current = { rules: wordEffects, enabled: wordEffectsEnabled };
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerWordEffect = useCallback((emoji: string, word?: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setEffectBurst({ id, emoji, word });
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    burstTimerRef.current = setTimeout(() => {
      setEffectBurst((curr) => (curr?.id === id ? null : curr));
    }, 2350);
  }, []);

  const [booting, setBooting] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceInfo>({
    name: "Boss Hub",
    allowPublicSignup: false,
    r2Enabled: false,
    telegramEnabled: false,
    storageBackend: "d1",
    maxUploadBytes: 8 * 1024 * 1024,
  });

  const [channels, setChannels] = useState<Channel[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string>("ch_general");
  const [messages, setMessages] = useState<Message[]>([]);
  const [pinned, setPinned] = useState<Message[]>([]);
  const [channelFiles, setChannelFiles] = useState<FileItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [members, setMembers] = useState<User[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [typingMap, setTypingMap] = useState<Record<string, { name: string; channelId: string | null; until: number }>>({});
  const [wsConnected, setWsConnected] = useState(false);

  const [showMobileChat, setShowMobileChat] = useState(false);
  // Only open the right info panel automatically on desktop (lg >= 1024px)
  // so mobile users immediately see the clean chat list without an overlay blocking the screen.
  const [showRightPanel, setShowRightPanel] = useState(
    () => (typeof window !== "undefined" ? window.innerWidth >= 1024 : false)
  );
  const [rightTab, setRightTab] = useState<RightTab>("files");
  const [modal, setModal] = useState<null | "new-channel" | "vault" | "search" | "settings">(null);
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const activeChannelRef = useRef<string>(activeChannelId);
  activeChannelRef.current = activeChannelId;

  // Keep refs in sync for reliable mobile hardware/gesture Back button handling
  const navStateRef = useRef({
    showMobileChat,
    showRightPanel,
    modal,
    previewFile,
  });
  navStateRef.current = { showMobileChat, showRightPanel, modal, previewFile };

  // Handle mobile hardware/gesture Back button via History API
  useEffect(() => {
    function onPopState() {
      const { previewFile: pf, modal: m, showRightPanel: rp, showMobileChat: mc } =
        navStateRef.current;

      if (pf) {
        setPreviewFile(null);
        return;
      }
      if (m) {
        setModal(null);
        return;
      }
      if (rp && window.innerWidth < 1024) {
        setShowRightPanel(false);
        return;
      }
      if (mc) {
        setShowMobileChat(false);
      }
    }

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function openModal(next: "new-channel" | "vault" | "search" | "settings") {
    if (window.innerWidth < 1024 && !modal) {
      window.history.pushState({ bhOverlay: "modal" }, "");
    }
    setModal(next);
  }

  function closeModal() {
    setModal(null);
    if (window.history.state?.bhOverlay === "modal") {
      window.history.back();
    }
  }

  function openPreview(file: FileItem) {
    if (window.innerWidth < 1024 && !previewFile) {
      window.history.pushState({ bhOverlay: "preview" }, "");
    }
    setPreviewFile(file);
  }

  function closePreview() {
    setPreviewFile(null);
    if (window.history.state?.bhOverlay === "preview") {
      window.history.back();
    }
  }

  function handleBackMobile() {
    if (window.history.state?.bhView === "chat") {
      window.history.back();
    } else {
      setShowMobileChat(false);
    }
  }

  function handleToggleRightPanel() {
    const next = !showRightPanel;
    if (window.innerWidth < 1024) {
      if (next) {
        window.history.pushState({ bhOverlay: "drawer" }, "");
      } else if (window.history.state?.bhOverlay === "drawer") {
        window.history.back();
        return;
      }
    }
    setShowRightPanel(next);
  }

  const urlParams = new URLSearchParams(window.location.search);
  const authError = urlParams.get("auth_error");
  const deniedEmail = urlParams.get("email");

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    try {
      localStorage.setItem("boss-hub-theme", darkMode ? "dark" : "light");
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.setAttribute("data-interface", interfaceStyle);
    saveInterfaceStyle(interfaceStyle);
  }, [interfaceStyle]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme-preset", themePreset);
    saveColorTheme(themePreset);
  }, [themePreset]);

  useEffect(() => {
    saveWordEffects(wordEffects);
  }, [wordEffects]);

  useEffect(() => {
    saveWordEffectsEnabled(wordEffectsEnabled);
  }, [wordEffectsEnabled]);

  // Global Ctrl+K shortcut for search
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (user) setModal("search");
      }
      if (e.key === "Escape") {
        setPreviewFile(null);
        setModal(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [user]);

  const loadChannels = useCallback(async () => {
    const res = await api<{ channels: Channel[] }>("/api/channels");
    setChannels(res.channels);
    if (res.channels.length > 0 && !res.channels.some((c) => c.id === activeChannelRef.current)) {
      setActiveChannelId(res.channels[0].id);
    }
  }, []);

  const loadMembers = useCallback(async () => {
    const res = await api<{ members: User[] }>("/api/members");
    setMembers(res.members);
  }, []);

  const loadChannelData = useCallback(async (chId: string) => {
    const [msgRes, fileRes, taskRes] = await Promise.all([
      api<{ messages: Message[]; pinned: Message[] }>(`/api/channels/${chId}/messages?limit=80`),
      api<{ files: FileItem[] }>(`/api/files?channelId=${encodeURIComponent(chId)}`),
      api<{ tasks: TaskItem[] }>(`/api/channels/${chId}/tasks`),
    ]);
    setMessages(msgRes.messages);
    setPinned(msgRes.pinned);
    setChannelFiles(fileRes.files);
    setTasks(taskRes.tasks);
    api(`/api/channels/${chId}/read`, { method: "POST" }).catch(() => {});
  }, []);

  // Boot auth check
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const status = await api<AuthStatus>("/api/auth/status");
        if (!active) return;
        setAuthStatus(status);
        try {
          const me = await api<{ user: User; workspace: WorkspaceInfo }>("/api/auth/me");
          if (!active) return;
          setUser(me.user);
          setWorkspace(me.workspace);
        } catch {
          if (active) setUser(null);
        }
      } catch {
        // offline
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Load workspace data when authenticated
  useEffect(() => {
    if (!user) return;
    loadChannels().catch(() => {});
    loadMembers().catch(() => {});
  }, [user, loadChannels, loadMembers]);

  // Load active channel messages/files/tasks
  useEffect(() => {
    if (!user || !activeChannelId) return;
    loadChannelData(activeChannelId).catch(() => {});
  }, [user, activeChannelId, loadChannelData]);

  // Real-time WebSocket connection via Cloudflare Durable Object
  useEffect(() => {
    if (!user) {
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
      return;
    }

    let closedByUs = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    function connect() {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${window.location.host}/api/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25000);
      };

      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data) as { type: string; payload: any };
          if (data.type === "presence:update") {
            setOnlineUsers(data.payload?.users || []);
          } else if (data.type === "typing") {
            const { userId, name, isTyping, channelId } = data.payload || {};
            if (!userId || userId === user?.id) return;
            setTypingMap((prev) => {
              const next = { ...prev };
              if (isTyping) {
                next[userId] = { name, channelId, until: Date.now() + 2600 };
              } else {
                delete next[userId];
              }
              return next;
            });
          } else if (data.type === "message:created") {
            const incoming = data.payload?.message as Message | undefined;
            if (!incoming) return;
            if (incoming.channel_id === activeChannelRef.current) {
              setMessages((prev) =>
                prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
              );
              api(`/api/channels/${incoming.channel_id}/read`, { method: "POST" }).catch(() => {});
              // Trigger live word effect when someone else sends a matching keyword!
              if (
                incoming.user_id !== user?.id &&
                incoming.body &&
                wordEffectsRef.current.enabled
              ) {
                const hit = matchWordEffect(incoming.body, wordEffectsRef.current.rules);
                if (hit) triggerWordEffect(hit.emoji, hit.word);
              }
            }
            loadChannels().catch(() => {});
          } else if (data.type === "message:updated") {
            const updated = data.payload?.message as Message | undefined;
            if (!updated) return;
            if (updated.channel_id === activeChannelRef.current) {
              setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
              setPinned((prev) => {
                const without = prev.filter((p) => p.id !== updated.id);
                return updated.is_pinned && !updated.deleted_at ? [updated, ...without] : without;
              });
            }
            loadChannels().catch(() => {});
          } else if (data.type === "message:deleted") {
            const { messageId, channelId } = data.payload || {};
            if (channelId === activeChannelRef.current) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === messageId
                    ? { ...m, deleted_at: new Date().toISOString(), body: "", is_pinned: false }
                    : m
                )
              );
              setPinned((prev) => prev.filter((p) => p.id !== messageId));
            }
            loadChannels().catch(() => {});
          } else if (data.type === "file:uploaded") {
            const file = data.payload?.file as FileItem | undefined;
            if (file && file.channel_id === activeChannelRef.current) {
              setChannelFiles((prev) =>
                prev.some((f) => f.id === file.id) ? prev : [file, ...prev]
              );
            }
            loadChannels().catch(() => {});
          } else if (data.type === "file:deleted") {
            const { fileId, channelId } = data.payload || {};
            if (channelId === activeChannelRef.current) {
              setChannelFiles((prev) => prev.filter((f) => f.id !== fileId));
            }
            loadChannels().catch(() => {});
          } else if (data.type === "task:updated") {
            if (data.payload?.channelId === activeChannelRef.current) {
              api<{ tasks: TaskItem[] }>(`/api/channels/${activeChannelRef.current}/tasks`)
                .then((r) => setTasks(r.tasks))
                .catch(() => {});
            }
            loadChannels().catch(() => {});
          } else if (data.type === "channel:updated") {
            loadChannels().catch(() => {});
          } else if (data.type === "workspace:updated") {
            setWorkspace((prev) => ({
              ...prev,
              name: data.payload?.name || prev.name,
              allowPublicSignup: Boolean(data.payload?.allowPublicSignup),
            }));
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingTimer) clearInterval(pingTimer);
        if (!closedByUs) {
          reconnectTimer = setTimeout(connect, 2200);
        }
      };
    }

    connect();

    return () => {
      closedByUs = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [user, loadChannels]);

  // Prune stale typing indicators
  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      setTypingMap((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const [k, v] of Object.entries(next)) {
          if (v.until < now) {
            delete next[k];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) ?? null,
    [channels, activeChannelId]
  );

  const typingUsers = useMemo(
    () =>
      Object.values(typingMap)
        .filter((t) => t.channelId === activeChannelId)
        .map((t) => t.name.split(" ")[0]),
    [typingMap, activeChannelId]
  );

  async function handleLoggedIn(u: User) {
    window.history.replaceState({}, "", "/");
    setUser(u);
    const me = await api<{ user: User; workspace: WorkspaceInfo }>("/api/auth/me").catch(() => null);
    if (me) setWorkspace(me.workspace);
  }

  async function handleLogout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    setMessages([]);
    setChannels([]);
    setOnlineUsers([]);
  }

  function handleSelectChannel(id: string) {
    setActiveChannelId(id);
    if (window.innerWidth < 768) {
      if (!showMobileChat) {
        window.history.pushState({ bhView: "chat", channelId: id }, "");
      } else {
        window.history.replaceState({ bhView: "chat", channelId: id }, "");
      }
    }
    setShowMobileChat(true);
    setChannels((prev) => prev.map((c) => (c.id === id ? { ...c, unread_count: 0 } : c)));
  }

  async function handleCreateChannel(payload: {
    name: string;
    description: string;
    kind: "channel" | "dm";
    color: string;
  }) {
    const res = await api<{ channel: Channel }>("/api/channels", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await loadChannels();
    setActiveChannelId(res.channel.id);
    if (window.innerWidth < 768) {
      window.history.pushState({ bhView: "chat", channelId: res.channel.id }, "");
    }
    setShowMobileChat(true);
    showToast(`Created "${res.channel.name}"`);
  }

  async function handleSendMessage(payload: {
    body: string;
    replyToId: string | null;
    sourceTag: SourceTag;
  }) {
    if (!activeChannelId || !user) return;
    const channelId = activeChannelId;
    const tempId = `temp_${crypto.randomUUID()}`;
    const replySrc = payload.replyToId
      ? messages.find((m) => m.id === payload.replyToId)
      : undefined;

    // 1. Show message bubble INSTANTLY (0ms perceived latency!)
    const optimistic: Message = {
      id: tempId,
      channel_id: channelId,
      user_id: user.id,
      author_name: user.name,
      author_email: user.email,
      author_avatar: user.avatar_url,
      body: payload.body,
      reply_to_id: payload.replyToId,
      reply_preview: replySrc
        ? { id: replySrc.id, author_name: replySrc.author_name, body: replySrc.body.slice(0, 120) }
        : null,
      source_tag: payload.sourceTag,
      is_pinned: false,
      edited_at: null,
      deleted_at: null,
      created_at: new Date().toISOString().replace("T", " ").slice(0, 19),
      reactions: [],
      files: [],
      _localStatus: "sending",
    };

    setMessages((prev) => [...prev, optimistic]);
    if (wordEffectsRef.current.enabled) {
      const hit = matchWordEffect(payload.body, wordEffectsRef.current.rules);
      if (hit) triggerWordEffect(hit.emoji, hit.word);
    }
    setChannels((prev) =>
      prev.map((c) =>
        c.id === channelId
          ? {
              ...c,
              last_message_body: payload.body,
              last_message_author: user.name,
              last_message_at: optimistic.created_at,
            }
          : c
      )
    );

    // 2. Sync to Cloudflare D1 + Durable Object in background
    try {
      const res = await api<{ message: Message }>(`/api/channels/${channelId}/messages`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setMessages((prev) => {
        // Deduplicate if WebSocket already delivered the real message first
        const hasReal = prev.some((m) => m.id === res.message.id);
        if (hasReal) return prev.filter((m) => m.id !== tempId);
        return prev.map((m) => (m.id === tempId ? res.message : m));
      });
      loadChannels().catch(() => {});
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, _localStatus: "failed" } : m))
      );
      showToast(err instanceof Error ? err.message : "Failed to send message");
    }
  }

  async function handleUploadFile(payload: {
    file: File;
    caption: string;
    sourceTag: SourceTag;
    replyToId: string | null;
  }) {
    if (!activeChannelId || !user) return;
    const channelId = activeChannelId;
    const tempId = `temp_file_${crypto.randomUUID()}`;

    // Show bespoke Aura-Forming Upload Card immediately inside chat!
    const optimisticFileMsg: Message = {
      id: tempId,
      channel_id: channelId,
      user_id: user.id,
      author_name: user.name,
      author_email: user.email,
      author_avatar: user.avatar_url,
      body: payload.caption,
      reply_to_id: payload.replyToId,
      reply_preview: null,
      source_tag: payload.sourceTag,
      is_pinned: false,
      edited_at: null,
      deleted_at: null,
      created_at: new Date().toISOString().replace("T", " ").slice(0, 19),
      reactions: [],
      files: [],
      _localStatus: "uploading",
      _uploadProgress: 6,
      _uploadFileName: payload.file.name,
      _uploadFileSize: payload.file.size,
      _uploadMimeType: payload.file.type,
    };

    setMessages((prev) => [...prev, optimisticFileMsg]);
    setUploading(true);

    try {
      const form = new FormData();
      form.append("file", payload.file);
      form.append("caption", payload.caption);
      form.append("sourceTag", payload.sourceTag);
      if (payload.replyToId) form.append("replyToId", payload.replyToId);

      const res = await uploadWithProgress<{ message: Message; file: FileItem }>(
        `/api/channels/${channelId}/files`,
        form,
        (percent, phase) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempId
                ? { ...m, _localStatus: phase, _uploadProgress: percent }
                : m
            )
          );
        }
      );

      setMessages((prev) => {
        const hasReal = prev.some((m) => m.id === res.message.id);
        if (hasReal) return prev.filter((m) => m.id !== tempId);
        return prev.map((m) => (m.id === tempId ? res.message : m));
      });
      setChannelFiles((prev) =>
        prev.some((f) => f.id === res.file.id) ? prev : [res.file, ...prev]
      );
      showToast(`Uploaded ${res.file.filename}`);
      loadChannels().catch(() => {});
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      showToast(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleEditMessage(messageId: string, body: string) {
    const res = await api<{ message: Message }>(`/api/messages/${messageId}`, {
      method: "PATCH",
      body: JSON.stringify({ body }),
    });
    setMessages((prev) => prev.map((m) => (m.id === messageId ? res.message : m)));
  }

  async function handleDeleteMessage(messageId: string) {
    await api(`/api/messages/${messageId}`, { method: "DELETE" });
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, deleted_at: new Date().toISOString(), body: "", is_pinned: false }
          : m
      )
    );
    setPinned((prev) => prev.filter((p) => p.id !== messageId));
  }

  async function handleTogglePin(messageId: string, nextPinned: boolean) {
    const res = await api<{ message: Message }>(`/api/messages/${messageId}`, {
      method: "PATCH",
      body: JSON.stringify({ isPinned: nextPinned }),
    });
    setMessages((prev) => prev.map((m) => (m.id === messageId ? res.message : m)));
    setPinned((prev) => {
      const rest = prev.filter((p) => p.id !== messageId);
      return nextPinned ? [res.message, ...rest] : rest;
    });
    showToast(nextPinned ? "Pinned to decisions" : "Unpinned");
  }

  async function handleToggleReaction(messageId: string, emoji: string) {
    const res = await api<{ message: Message }>(`/api/messages/${messageId}/reactions`, {
      method: "POST",
      body: JSON.stringify({ emoji }),
    });
    if (res.message) {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? res.message : m)));
    }
  }

  function handleTyping(isTyping: boolean) {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "typing",
          payload: { isTyping, channelId: activeChannelId },
        })
      );
    }
  }

  async function handleDeleteFile(fileId: string) {
    await api(`/api/files/${fileId}`, { method: "DELETE" });
    setChannelFiles((prev) => prev.filter((f) => f.id !== fileId));
    setMessages((prev) =>
      prev.map((m) => ({ ...m, files: m.files.filter((f) => f.id !== fileId) }))
    );
    showToast("File removed");
  }

  async function handleCreateTask(title: string, assigneeId: string | null) {
    const res = await api<{ task: TaskItem }>(`/api/channels/${activeChannelId}/tasks`, {
      method: "POST",
      body: JSON.stringify({ title, assigneeId }),
    });
    setTasks((prev) => [res.task, ...prev]);
  }

  async function handleUpdateTaskStatus(taskId: string, status: TaskItem["status"]) {
    const res = await api<{ task: TaskItem }>(`/api/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    setTasks((prev) => prev.map((t) => (t.id === taskId ? res.task : t)));
  }

  async function handleDeleteTask(taskId: string) {
    await api(`/api/tasks/${taskId}`, { method: "DELETE" });
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  }

  const viewKey = booting ? "booting" : !user ? "login" : "workspace";

  const isMessenger = interfaceStyle === "messenger";
  const isDiscord = interfaceStyle === "discord";

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait" onExitComplete={() => window.scrollTo(0, 0)}>
        {booting ? (
          <motion.div
            key="booting"
            {...PAGE_TRANSITION}
            className="aura-canvas flex h-[100dvh] items-center justify-center"
          >
            <div className="flex flex-col items-center gap-3">
              <img src="/icon.svg" alt="Boss Hub" className="h-12 w-12" />
              <p className="text-xs font-medium text-[var(--text-muted)]">Loading Boss Hub...</p>
            </div>
          </motion.div>
        ) : !user ? (
          <motion.div key="login" {...PAGE_TRANSITION}>
            <LoginScreen
              status={authStatus}
              authError={authError}
              deniedEmail={deniedEmail}
              darkMode={darkMode}
              onToggleTheme={() => setDarkMode((d) => !d)}
              onLoggedIn={handleLoggedIn}
            />
          </motion.div>
        ) : (
          <motion.div
            key={viewKey}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: SMOOTH_EASE }}
            className={`aura-canvas flex h-[100dvh] w-full overflow-hidden transition-colors duration-300 ${
              isMessenger ? "md:gap-3 md:p-3" : ""
            }`}
          >
            {/* Discord Server Rail (desktop only when Discord interface is active) */}
            {isDiscord && (
              <nav
                aria-label="Discord workspace rail"
                className="hidden h-full w-[68px] shrink-0 flex-col items-center gap-2.5 border-r border-black/10 bg-[#e3e5e8] py-3 dark:border-white/5 dark:bg-[#1e1f22] md:flex"
              >
                <div className="relative flex w-full items-center justify-center">
                  <span className="absolute left-0 h-8 w-1 rounded-r-full bg-[#5865F2]" />
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#5865F2] shadow-md transition hover:rounded-xl">
                    <img src="/icon.svg" alt="Boss Hub" className="h-8 w-8" />
                  </div>
                </div>
                <span className="h-[2px] w-8 rounded-full bg-slate-400/35" />
                <button
                  onClick={() => openModal("new-channel")}
                  title="New Channel"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-emerald-600 shadow-xs transition-all hover:rounded-2xl hover:bg-emerald-500 hover:text-white dark:bg-[#313338] dark:text-emerald-400"
                >
                  <span className="text-xl font-bold leading-none">+</span>
                </button>
                <button
                  onClick={() => openModal("vault")}
                  title="File Vault"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-xs font-bold text-[#5865F2] shadow-xs transition-all hover:rounded-2xl hover:bg-[#5865F2] hover:text-white dark:bg-[#313338]"
                >
                  PDF
                </button>
                <button
                  onClick={() => {
                    setSettingsInitialTab("appearance");
                    openModal("settings");
                  }}
                  title="Change Interface & Theme"
                  className="mt-auto flex h-11 w-11 items-center justify-center rounded-full bg-white text-sm shadow-xs transition-all hover:rounded-2xl hover:bg-[#5865F2] hover:text-white dark:bg-[#313338]"
                >
                  🎨
                </button>
              </nav>
            )}

            {/* Left Sidebar (hidden on small screens when viewing chat) */}
            <div className={`${showMobileChat ? "hidden md:flex" : "flex"} h-full w-full md:w-auto`}>
              <Sidebar
                workspaceName={workspace.name}
                user={user}
                channels={channels}
                activeChannelId={activeChannelId}
                onlineUsers={onlineUsers}
                darkMode={darkMode}
                connected={wsConnected}
                interfaceStyle={interfaceStyle}
                onSelectChannel={handleSelectChannel}
                onOpenNewChannel={() => openModal("new-channel")}
                onOpenSearch={() => openModal("search")}
                onOpenVault={() => openModal("vault")}
                onOpenSettings={() => {
                  setSettingsInitialTab("team");
                  openModal("settings");
                }}
                onOpenAppearance={() => {
                  setSettingsInitialTab("appearance");
                  openModal("settings");
                }}
                onToggleTheme={() => setDarkMode((d) => !d)}
                onLogout={handleLogout}
              />
            </div>

            {/* Main Chat Pane */}
            <div className={`${showMobileChat ? "flex" : "hidden md:flex"} h-full min-w-0 flex-1`}>
              <ChatPane
                channel={activeChannel}
                messages={messages}
                pinnedCount={pinned.length}
                currentUser={user}
                typingUsers={typingUsers}
                uploading={uploading}
                interfaceStyle={interfaceStyle}
                wordEffects={wordEffects}
                wordEffectsEnabled={wordEffectsEnabled}
                onTriggerWordEffect={triggerWordEffect}
                onBackMobile={handleBackMobile}
                onToggleInfo={handleToggleRightPanel}
                onOpenPinned={() => {
                  if (window.innerWidth < 1024 && !showRightPanel) {
                    window.history.pushState({ bhOverlay: "drawer" }, "");
                  }
                  setShowRightPanel(true);
                  setRightTab("pinned");
                }}
                onSendMessage={handleSendMessage}
                onUploadFile={handleUploadFile}
                onEditMessage={handleEditMessage}
                onDeleteMessage={handleDeleteMessage}
                onTogglePin={handleTogglePin}
                onToggleReaction={handleToggleReaction}
                onTyping={handleTyping}
                onPreviewFile={openPreview}
              />
            </div>

            {/* Right Info Panel (Files, Pinned, Tasks, Members) */}
            <AnimatePresence>
              {showRightPanel && (
                <motion.div
                  {...MODAL_BACKDROP}
                  onClick={() => {
                    if (window.innerWidth < 1024) setShowRightPanel(false);
                  }}
                  className="fixed inset-0 z-30 flex justify-end bg-black/45 backdrop-blur-sm lg:static lg:z-auto lg:bg-transparent lg:backdrop-blur-none"
                >
                  <motion.div
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 24 }}
                    transition={{ duration: 0.22, ease: SMOOTH_EASE }}
                    onClick={(e) => e.stopPropagation()}
                    className="h-full w-[90vw] max-w-[340px] lg:w-auto lg:max-w-none"
                  >
                    <RightPanel
                      channel={activeChannel}
                      activeTab={rightTab}
                      files={channelFiles}
                      pinned={pinned}
                      tasks={tasks}
                      members={members}
                      onlineUsers={onlineUsers}
                      currentUser={user}
                      interfaceStyle={interfaceStyle}
                      onChangeTab={setRightTab}
                      onClose={() => {
                        if (window.innerWidth < 1024 && window.history.state?.bhOverlay === "drawer") {
                          window.history.back();
                        } else {
                          setShowRightPanel(false);
                        }
                      }}
                      onPreviewFile={openPreview}
                      onDeleteFile={handleDeleteFile}
                      onUnpinMessage={(id) => handleTogglePin(id, false)}
                      onCreateTask={handleCreateTask}
                      onUpdateTaskStatus={handleUpdateTaskStatus}
                      onDeleteTask={handleDeleteTask}
                      onOpenSettings={() => {
                        setSettingsInitialTab("team");
                        openModal("settings");
                      }}
                    />
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Modals */}
            <AnimatePresence>
              {modal === "new-channel" && (
                <NewChannelModal
                  key="modal-new-channel"
                  onClose={closeModal}
                  onCreate={handleCreateChannel}
                />
              )}
              {(modal === "vault" || modal === "search") && (
                <VaultModal
                  key={`modal-${modal}`}
                  mode={modal}
                  channels={channels}
                  currentUser={user}
                  storageBackend={
                    workspace.storageBackend || (workspace.r2Enabled ? "r2" : "d1")
                  }
                  maxUploadBytes={workspace.maxUploadBytes}
                  onClose={closeModal}
                  onJumpToChannel={handleSelectChannel}
                  onPreviewFile={openPreview}
                  onDeleteFile={handleDeleteFile}
                />
              )}
              {modal === "settings" && (
                <SettingsModal
                  key="modal-settings"
                  initialTab={settingsInitialTab}
                  user={user}
                  workspace={workspace}
                  authStatus={authStatus}
                  members={members}
                  darkMode={darkMode}
                  interfaceStyle={interfaceStyle}
                  themePreset={themePreset}
                  wordEffects={wordEffects}
                  wordEffectsEnabled={wordEffectsEnabled}
                  onToggleDarkMode={() => setDarkMode((d) => !d)}
                  onChangeInterface={(s) => {
                    setInterfaceStyle(s);
                    showToast(`Switched interface to ${s.charAt(0).toUpperCase() + s.slice(1)}`);
                  }}
                  onChangeThemePreset={setThemePreset}
                  onChangeWordEffects={setWordEffects}
                  onToggleWordEffectsEnabled={setWordEffectsEnabled}
                  onPreviewWordEffect={triggerWordEffect}
                  onClose={closeModal}
                  onRefreshMembers={loadMembers}
                  onWorkspaceUpdated={(next) =>
                    setWorkspace((prev) => ({ ...prev, ...next }))
                  }
                  onLoggedOut={handleLogout}
                />
              )}
            </AnimatePresence>

            <AnimatePresence>
              {previewFile && (
                <FilePreviewModal
                  key={previewFile.id}
                  file={previewFile}
                  onClose={closePreview}
                />
              )}
            </AnimatePresence>

            {/* Toast */}
            <AnimatePresence>
              {toast && (
                <motion.div
                  key="toast"
                  initial={{ opacity: 0, y: 16, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.95 }}
                  transition={{ duration: 0.18, ease: SMOOTH_EASE }}
                  className="pointer-events-none fixed bottom-20 left-1/2 z-[70] -translate-x-1/2 rounded-full bg-zinc-900 px-4 py-2 text-xs font-medium text-white shadow-xl dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {toast}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
      <WordEffectOverlay burst={effectBurst} />
    </MotionConfig>
  );
}
