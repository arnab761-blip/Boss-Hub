import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Download,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Info,
  MessageCircle,
  Mic,
  Paperclip,
  Pin,
  Reply,
  Send,
  SmilePlus,
  Trash2,
  Edit3,
  X,
} from "lucide-react";
import type { Channel, FileItem, Message, SourceTag, User } from "../lib/api";
import {
  QUICK_REACTIONS,
  SOURCE_META,
  formatBytes,
  formatFullDateTime,
  parseSqlUtc,
} from "../lib/api";
import { COLLAPSE_PANEL, MESSAGE_ENTER, PAGE_TRANSITION, SMOOTH_EASE } from "../lib/motion";
import type { ChatInterfaceStyle, WordEffectRule } from "../lib/appearance";
import { matchWordEffect } from "../lib/appearance";
import { Avatar } from "./Avatar";
import { VoiceMessagePlayer } from "./VoiceMessagePlayer";

interface ChatPaneProps {
  channel: Channel | null;
  messages: Message[];
  pinnedCount: number;
  currentUser: User;
  typingUsers: string[];
  uploading: boolean;
  interfaceStyle: ChatInterfaceStyle;
  wordEffects: WordEffectRule[];
  wordEffectsEnabled: boolean;
  onTriggerWordEffect: (emoji: string, word?: string) => void;
  onBackMobile: () => void;
  onToggleInfo: () => void;
  onOpenPinned: () => void;
  onSendMessage: (payload: {
    body: string;
    replyToId: string | null;
    sourceTag: SourceTag;
  }) => Promise<void>;
  onUploadFile: (payload: {
    file: File;
    caption: string;
    sourceTag: SourceTag;
    replyToId: string | null;
  }) => Promise<void>;
  onEditMessage: (messageId: string, body: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onTogglePin: (messageId: string, nextPinned: boolean) => Promise<void>;
  onToggleReaction: (messageId: string, emoji: string) => Promise<void>;
  onTyping: (isTyping: boolean) => void;
  onPreviewFile: (file: FileItem) => void;
}

function shouldShowDateDivider(prev: Message | undefined, curr: Message): boolean {
  if (!prev) return true;
  const a = parseSqlUtc(prev.created_at);
  const b = parseSqlUtc(curr.created_at);
  return (
    a.getFullYear() !== b.getFullYear() ||
    a.getMonth() !== b.getMonth() ||
    a.getDate() !== b.getDate()
  );
}

function formatDateDivider(sqlDate: string): string {
  const d = parseSqlUtc(sqlDate);
  const today = new Date();
  const isToday =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  if (isToday) return "Today";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

export const ChatPane: React.FC<ChatPaneProps> = ({
  channel,
  messages,
  pinnedCount,
  currentUser,
  typingUsers,
  uploading,
  interfaceStyle,
  wordEffects,
  wordEffectsEnabled,
  onTriggerWordEffect,
  onBackMobile,
  onToggleInfo,
  onOpenPinned,
  onSendMessage,
  onUploadFile,
  onEditMessage,
  onDeleteMessage,
  onTogglePin,
  onToggleReaction,
  onTyping,
  onPreviewFile,
}) => {
  const [text, setText] = useState("");
  const [sourceTag, setSourceTag] = useState<SourceTag>("boss_hub");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [reactPickerFor, setReactPickerFor] = useState<string | null>(null);
  const [activeActionMsgId, setActiveActionMsgId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // Voice recording state (Messenger/Telegram style)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingLevels, setRecordingLevels] = useState<number[]>(() => Array(20).fill(22));
  const [micError, setMicError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const shouldSendVoiceRef = useRef(false);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  function cleanupRecordingResources() {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordingSeconds(0);
    setRecordingLevels(Array(20).fill(22));
  }

  useEffect(() => {
    return () => {
      shouldSendVoiceRef.current = false;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      cleanupRecordingResources();
    };
  }, []);

  async function startVoiceRecording() {
    if (!channel || isRecording || uploading) return;
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMicError("Voice recording is not supported on this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      shouldSendVoiceRef.current = false;

      const mimeCandidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const sendIt = shouldSendVoiceRef.current;
        const mime = recorder.mimeType || chosenMime || "audio/webm";
        const chunks = audioChunksRef.current;
        cleanupRecordingResources();

        if (!sendIt || chunks.length === 0) return;

        const blob = new Blob(chunks, { type: mime });
        if (blob.size < 200) return;
        const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
        const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        const file = new File([blob], `voice-${stamp}.${ext}`, { type: mime });

        const replyIdToSend = replyTo?.id ?? null;
        const sourceToSend = sourceTag;
        setReplyTo(null);
        setSourceTag("boss_hub");

        void onUploadFile({
          file,
          caption: "",
          sourceTag: sourceToSend,
          replyToId: replyIdToSend,
        });
      };

      // Live Web Audio API waveform meter
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteFrequencyData(data);
            const bars: number[] = [];
            for (let i = 0; i < 20; i++) {
              const v = data[i % data.length] || 0;
              bars.push(Math.max(18, Math.min(100, Math.round((v / 255) * 100))));
            }
            setRecordingLevels(bars);
            animFrameRef.current = requestAnimationFrame(tick);
          };
          animFrameRef.current = requestAnimationFrame(tick);
        }
      } catch {
        // Fallback gently if analyser isn't available
      }

      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordingSeconds((s) => {
          if (s >= 299) {
            shouldSendVoiceRef.current = true;
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
              mediaRecorderRef.current.stop();
            }
            return s;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      cleanupRecordingResources();
      setMicError("Microphone permission denied. Allow mic access to send voice messages.");
    }
  }

  function cancelVoiceRecording() {
    shouldSendVoiceRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecordingResources();
    }
  }

  function finishAndSendVoiceRecording() {
    shouldSendVoiceRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [channel?.id, messages.length]);

  useEffect(() => {
    setReplyTo(null);
    setEditing(null);
    setPendingFile(null);
    setReactPickerFor(null);
    setActiveActionMsgId(null);
  }, [channel?.id]);

  function handleTextChange(val: string) {
    setText(val);
    onTyping(val.trim().length > 0);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => onTyping(false), 1800);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!channel || sending || uploading) return;

    if (editing) {
      if (!text.trim()) return;
      setSending(true);
      try {
        await onEditMessage(editing.id, text.trim());
        setEditing(null);
        setText("");
      } finally {
        setSending(false);
      }
      return;
    }

    if (pendingFile) {
      const fileToSend = pendingFile;
      const captionToSend = text.trim();
      const sourceToSend = sourceTag;
      const replyIdToSend = replyTo?.id ?? null;

      // Clear composer IMMEDIATELY for 0ms responsive feel
      setPendingFile(null);
      setText("");
      setReplyTo(null);
      setSourceTag("boss_hub");
      onTyping(false);

      void onUploadFile({
        file: fileToSend,
        caption: captionToSend,
        sourceTag: sourceToSend,
        replyToId: replyIdToSend,
      });
      return;
    }

    if (!text.trim()) return;
    const msgToSend = text.trim();
    const replyIdToSend = replyTo?.id ?? null;
    const sourceToSend = sourceTag;

    // Clear input IMMEDIATELY for 0ms instant Messenger-style sending!
    setText("");
    setReplyTo(null);
    setSourceTag("boss_hub");
    onTyping(false);

    void onSendMessage({
      body: msgToSend,
      replyToId: replyIdToSend,
      sourceTag: sourceToSend,
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) setPendingFile(dropped);
  }

  if (!channel) {
    return (
      <div className="flex flex-1 items-center justify-center bg-[var(--bg-panel)] p-6 text-center text-sm text-[var(--text-muted)]">
        Select a project chat on the left to start messaging.
      </div>
    );
  }

  const isMessenger = interfaceStyle === "messenger";
  const isWhatsApp = interfaceStyle === "whatsapp";
  const isTelegram = interfaceStyle === "telegram";
  const isInstagram = interfaceStyle === "instagram";
  const isDiscord = interfaceStyle === "discord";

  return (
    <main
      className={`aura-chat-surface flex h-full min-w-0 flex-1 flex-col transition-colors duration-300 ${
        isMessenger
          ? "md:overflow-hidden md:rounded-3xl md:border md:border-[var(--border-color)] md:shadow-[var(--shadow-sm)]"
          : ""
      }`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {/* Top Interface-specific sticky chat header */}
      <header
        className={`sticky top-0 z-10 flex items-center justify-between gap-2 border-b px-2.5 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] transition-colors duration-300 sm:gap-3 sm:px-4 ${
          isWhatsApp
            ? "border-transparent bg-[#008069] text-white shadow-sm dark:bg-[#202c33]"
            : isDiscord
              ? "border-black/10 bg-[#f2f3f5] dark:border-white/5 dark:bg-[#313338]"
              : isInstagram
                ? "border-slate-200/80 bg-white dark:border-zinc-800 dark:bg-black"
                : isTelegram
                  ? "border-slate-200/80 bg-white dark:border-[#1f2936] dark:bg-[#17212b]"
                  : "aura-glass border-[var(--border-color)]"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={onBackMobile}
            title="Back to Chats"
            aria-label="Back to Chats"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-200 active:scale-95 md:hidden ${
              isWhatsApp
                ? "text-white hover:bg-white/15"
                : "text-[var(--accent)] hover:bg-[var(--bg-hover)]"
            }`}
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          {isDiscord ? (
            <Hash className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white sm:h-10 sm:w-10"
              style={{ backgroundColor: channel.color || "#0084FF" }}
            >
              {channel.kind === "dm" ? (
                <MessageCircle className="h-5 w-5" />
              ) : (
                <Hash className="h-5 w-5" />
              )}
            </div>
          )}

          <div className={`min-w-0 ${isDiscord ? "flex items-center gap-2" : ""}`}>
            <h2
              className={`truncate text-[15px] font-bold ${
                isWhatsApp ? "text-white" : "text-[var(--text-primary)]"
              }`}
            >
              {isDiscord ? channel.slug || channel.name : channel.name}
            </h2>
            {isDiscord && (
              <span className="hidden h-4 w-[1px] bg-slate-400/35 sm:inline-block" />
            )}
            <p
              className={`truncate text-[11px] ${
                isWhatsApp
                  ? "text-white/80"
                  : isDiscord
                    ? "hidden text-[var(--text-muted)] sm:block"
                    : "text-[var(--text-muted)]"
              }`}
            >
              {typingUsers.length > 0
                ? `${typingUsers.join(", ")} typing...`
                : isWhatsApp
                  ? "tap info for files & members"
                  : channel.description || "Project chat & central file vault"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {pinnedCount > 0 && (
            <button
              onClick={onOpenPinned}
              title="Pinned decisions"
              className={`hidden items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition sm:inline-flex ${
                isWhatsApp
                  ? "bg-white/20 text-white hover:bg-white/30"
                  : "bg-amber-500/12 text-amber-600 hover:bg-amber-500/20 dark:text-amber-400"
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
              {pinnedCount}
            </button>
          )}
          <button
            onClick={onToggleInfo}
            title="Files, Pins, Tasks & Members"
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-all duration-200 hover:scale-105 active:scale-95 ${
              isWhatsApp
                ? "text-white hover:bg-white/15"
                : "text-[var(--accent)] hover:bg-[var(--bg-hover)]"
            }`}
          >
            <Info className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Message feed with smooth channel transition */}
      <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-5">
        <AnimatePresence mode="wait">
          <motion.div
            key={channel.id}
            {...PAGE_TRANSITION}
          >
            {messages.length === 0 ? (
          <div className="aura-glass mx-auto mt-10 flex max-w-md flex-col items-center justify-center rounded-3xl border border-[var(--border-color)] px-8 py-12 text-center shadow-[var(--shadow-md)]">
            <div
              className="aura-orb flex h-16 w-16 items-center justify-center rounded-full text-white"
              style={{ backgroundColor: channel.color || "#0084FF" }}
            >
              {channel.kind === "dm" ? (
                <MessageCircle className="h-8 w-8" />
              ) : (
                <Hash className="h-8 w-8" />
              )}
            </div>
            <h3 className="mt-4 text-lg font-bold text-[var(--text-primary)]">
              {channel.name}
            </h3>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              {channel.description ||
                "Start chatting here or drop a PDF/file. Everything stays searchable in one place."}
            </p>
            <p className="mt-3 rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[11px] text-[var(--text-muted)]">
              Tip: Tag messages copied from Messenger / Telegram / WhatsApp below
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {messages.map((m, idx) => {
              const prev = messages[idx - 1];
              const isSelf = m.user_id === currentUser.id;
              const isDiscord = interfaceStyle === "discord";
              const isInlineTime =
                interfaceStyle === "telegram" || interfaceStyle === "whatsapp";
              const isInstagram = interfaceStyle === "instagram";
              const matchedEffect =
                wordEffectsEnabled && !m.deleted_at && m.body
                  ? matchWordEffect(m.body, wordEffects)
                  : null;
              const shortClock = parseSqlUtc(m.created_at).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
              });
              const showDate = shouldShowDateDivider(prev, m);
              const isGrouped =
                !showDate &&
                prev &&
                prev.user_id === m.user_id &&
                !prev.deleted_at &&
                parseSqlUtc(m.created_at).getTime() - parseSqlUtc(prev.created_at).getTime() <
                  5 * 60 * 1000;

              return (
                <React.Fragment key={m.id}>
                  {showDate && (
                    <div className="flex items-center justify-center py-3">
                      <span className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                        {formatDateDivider(m.created_at)}
                      </span>
                    </div>
                  )}

                  <motion.div
                    initial={MESSAGE_ENTER.initial}
                    animate={MESSAGE_ENTER.animate}
                    transition={MESSAGE_ENTER.transition}
                    className={
                      isDiscord
                        ? `group flex w-full items-start gap-3 rounded-lg px-2.5 py-1 transition-colors hover:bg-black/5 dark:hover:bg-white/5 ${
                            isGrouped ? "mt-0" : "mt-3 pt-1.5"
                          }`
                        : `group flex items-end gap-2 ${
                            isSelf ? "justify-end" : "justify-start"
                          } ${isGrouped ? "mt-0.5" : "mt-3"}`
                    }
                  >
                    {/* Avatar: always left in Discord, other user only in bubble layouts */}
                    {(isDiscord || !isSelf) && (
                      <div className={isDiscord ? "w-9 shrink-0 pt-0.5" : "w-7 shrink-0"}>
                        {!isGrouped && (
                          <Avatar
                            name={m.author_name}
                            src={m.author_avatar}
                            size={isDiscord ? "sm" : "xs"}
                          />
                        )}
                      </div>
                    )}

                    {/* Message column */}
                    <div
                      className={`relative flex flex-col ${
                        isDiscord
                          ? "min-w-0 flex-1 items-start"
                          : `max-w-[85%] sm:max-w-[70%] ${
                              isSelf ? "items-end" : "items-start"
                            }`
                      }`}
                    >
                      {/* Author name & badges */}
                      {!isGrouped && !m.deleted_at && (isDiscord || !isInlineTime || !isSelf) && (
                        <div
                          className={`mb-1 flex items-center gap-1.5 px-1 text-[11px] ${
                            !isDiscord && isSelf ? "flex-row-reverse" : ""
                          }`}
                        >
                          <span
                            className={`font-semibold ${
                              isDiscord
                                ? "text-[13px] text-[var(--text-primary)]"
                                : "text-[var(--text-secondary)]"
                            }`}
                          >
                            {isSelf && !isDiscord ? "You" : m.author_name}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)]">
                            {formatFullDateTime(m.created_at)}
                          </span>
                          {m.source_tag !== "boss_hub" && (
                            <span
                              className={`rounded border px-1.5 py-0 text-[9px] font-semibold ${SOURCE_META[m.source_tag].badgeClass}`}
                            >
                              from {SOURCE_META[m.source_tag].label}
                            </span>
                          )}
                          {m.is_pinned && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0 text-[9px] font-semibold text-amber-600 dark:text-amber-400">
                              <Pin className="h-2.5 w-2.5" /> Pinned
                            </span>
                          )}
                        </div>
                      )}

                      {/* Reply quote */}
                      {m.reply_preview && !m.deleted_at && (
                        <div
                          className={`mb-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] ${
                            isSelf ? "text-right" : "text-left"
                          }`}
                        >
                          <span className="font-semibold">{m.reply_preview.author_name}:</span>{" "}
                          <span className="opacity-85">{m.reply_preview.body}</span>
                        </div>
                      )}

                      {/* Action toolbar + bubble */}
                      <div
                        className={`flex items-center gap-1.5 ${
                          isSelf ? "flex-row-reverse" : "flex-row"
                        }`}
                      >
                        {m.deleted_at ? (
                          <div className="rounded-2xl border border-dashed border-[var(--border-color)] px-3.5 py-2 text-xs italic text-[var(--text-muted)]">
                            Message deleted
                          </div>
                        ) : m._localStatus === "uploading" || m._localStatus === "syncing" ? (
                          /* Bespoke Aura-Forming Media Upload Card */
                          <div className="aura-upload-card w-full min-w-[240px] max-w-[min(300px,78vw)] rounded-2xl p-3.5">
                            <div className="aura-upload-breathe pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full" />
                            <div className="relative flex items-center gap-3">
                              {/* Orbiting Aura Halo Icon */}
                              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
                                <div className="aura-upload-glow absolute inset-0 rounded-full opacity-90" />
                                <div className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-panel-solid)] text-[var(--accent)]">
                                  {m._uploadMimeType?.startsWith("video/") ? (
                                    <Film className="h-4.5 w-4.5" />
                                  ) : m._uploadMimeType?.startsWith("audio/") ? (
                                    <Mic className="h-4.5 w-4.5" />
                                  ) : m._uploadMimeType?.startsWith("image/") ? (
                                    <ImageIcon className="h-4.5 w-4.5" />
                                  ) : (
                                    <FileText className="h-4.5 w-4.5" />
                                  )}
                                </div>
                              </div>

                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                                  {m._uploadFileName || "Uploading file..."}
                                </p>
                                <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px]">
                                  <span className="font-medium text-[var(--accent)]">
                                    {m._localStatus === "syncing"
                                      ? "Securing in Vault..."
                                      : `Uploading · ${m._uploadProgress ?? 0}%`}
                                  </span>
                                  <span className="text-[var(--text-muted)]">
                                    {m._uploadFileSize ? formatBytes(m._uploadFileSize) : ""}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Shimmering Aura Progress Bar */}
                            <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-400/20 dark:bg-white/10">
                              <div
                                className="aura-progress-fill relative h-full overflow-hidden rounded-full transition-[width] duration-200 ease-out"
                                style={{
                                  width: `${Math.max(8, m._localStatus === "syncing" ? 100 : m._uploadProgress ?? 8)}%`,
                                }}
                              >
                                <div className="aura-progress-shimmer absolute inset-0 w-1/2" />
                              </div>
                            </div>

                            {m.body && (
                              <p className="mt-2 truncate text-[11px] text-[var(--text-secondary)]">
                                {m.body}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div
                            className="space-y-1.5"
                            onClick={() => {
                              if (m._localStatus) return;
                              setActiveActionMsgId((curr) => (curr === m.id ? null : m.id));
                            }}
                          >
                            {m.body && (
                              <div
                                className={
                                  isDiscord
                                    ? `whitespace-pre-wrap break-words text-[14.5px] leading-relaxed text-[var(--text-primary)] ${
                                        m._localStatus === "sending" ? "opacity-75" : "opacity-100"
                                      }`
                                    : `whitespace-pre-wrap break-words px-3.5 py-2 text-[14px] leading-relaxed shadow-[var(--shadow-sm)] transition-opacity duration-200 ${
                                        isInstagram
                                          ? "rounded-[22px]"
                                          : isInlineTime
                                            ? isSelf
                                              ? "rounded-xl rounded-br-xs"
                                              : "rounded-xl rounded-bl-xs"
                                            : isSelf
                                              ? "rounded-2xl rounded-br-md"
                                              : "rounded-2xl rounded-bl-md"
                                      } ${
                                        isSelf
                                          ? "bubble-self"
                                          : "border border-[var(--border-color)]/70 bg-[var(--bg-bubble-other)] text-[var(--text-primary)] backdrop-blur-sm"
                                      } ${m._localStatus === "sending" ? "opacity-80" : "opacity-100"}`
                                }
                              >
                                {m.body}
                                {m.edited_at && (
                                  <span
                                    className={`ml-1.5 text-[10px] ${
                                      isSelf && !isDiscord ? "opacity-70" : "text-[var(--text-muted)]"
                                    }`}
                                  >
                                    (edited)
                                  </span>
                                )}
                                {isInlineTime && !isDiscord && (
                                  <span
                                    className={`ml-2 inline-flex items-center gap-0.5 align-bottom text-[9.5px] ${
                                      isSelf ? "opacity-75" : "text-[var(--text-muted)]"
                                    }`}
                                  >
                                    {shortClock}
                                    {isSelf && !m._localStatus && (
                                      <Check className="inline h-3 w-3" />
                                    )}
                                  </span>
                                )}
                                {matchedEffect && (
                                  <button
                                    type="button"
                                    title={`Replay ${matchedEffect.emoji} word effect`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onTriggerWordEffect(matchedEffect.emoji, matchedEffect.word);
                                    }}
                                    style={
                                      isSelf && !isDiscord
                                        ? {
                                            backgroundColor: "var(--bubble-self-chip)",
                                            color: "var(--bubble-self-text)",
                                          }
                                        : undefined
                                    }
                                    className={`ml-1.5 inline-flex items-center rounded-full px-1.5 py-0 text-[10px] leading-tight transition hover:scale-110 ${
                                      isSelf && !isDiscord
                                        ? ""
                                        : "bg-slate-500/15 hover:bg-slate-500/25"
                                    }`}
                                  >
                                    {matchedEffect.emoji}
                                  </button>
                                )}
                              </div>
                            )}
                            {m._localStatus === "sending" && (
                              <p className="px-1 text-right text-[10px] text-[var(--text-muted)]">
                                Sending...
                              </p>
                            )}
                            {m._localStatus === "failed" && (
                              <p className="px-1 text-right text-[10px] font-medium text-red-500">
                                Failed to send — please try again
                              </p>
                            )}

                            {/* Attached files */}
                            {m.files.length > 0 && (
                              <div className="space-y-1.5">
                                {m.files.map((f) => {
                                  const isImg = f.mime_type.startsWith("image/");
                                  const isVideo = f.mime_type.startsWith("video/");
                                  const isPdf = f.mime_type === "application/pdf";
                                  if (isImg) {
                                    return (
                                      <button
                                        key={f.id}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onPreviewFile(f);
                                        }}
                                        className="block overflow-hidden rounded-2xl border border-[var(--border-color)] shadow-sm transition hover:opacity-95"
                                      >
                                        <img
                                          src={`/api/files/${f.id}/content`}
                                          alt={f.filename}
                                          className="max-h-64 max-w-[min(260px,68vw)] object-cover"
                                        />
                                      </button>
                                    );
                                  }
                                  if (isVideo) {
                                    return (
                                      <div
                                        key={f.id}
                                        onClick={(e) => e.stopPropagation()}
                                        className="overflow-hidden rounded-2xl border border-[var(--border-color)] bg-black/90 shadow-sm"
                                      >
                                        <video
                                          src={`/api/files/${f.id}/content`}
                                          controls
                                          preload="metadata"
                                          className="max-h-64 max-w-[min(280px,72vw)]"
                                        />
                                        <div className="flex items-center justify-between gap-2 bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[10px] text-[var(--text-muted)]">
                                          <button
                                            onClick={() => onPreviewFile(f)}
                                            className="truncate font-semibold text-[var(--text-primary)] hover:text-[var(--accent)]"
                                          >
                                            {f.filename}
                                          </button>
                                          <span className="shrink-0">{formatBytes(f.size_bytes)}</span>
                                        </div>
                                      </div>
                                    );
                                  }
                                  if (f.mime_type.startsWith("audio/")) {
                                    return (
                                      <VoiceMessagePlayer key={f.id} file={f} isSelf={isSelf} />
                                    );
                                  }
                                  return (
                                    <div
                                      key={f.id}
                                      onClick={(e) => e.stopPropagation()}
                                      className="flex w-full max-w-[min(290px,74vw)] items-center gap-2.5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-subtle)] p-2.5 shadow-sm"
                                    >
                                      <div
                                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                          isPdf
                                            ? "bg-red-500/15 text-red-500"
                                            : "bg-violet-500/15 text-violet-500"
                                        }`}
                                      >
                                        <FileText className="h-5 w-5" />
                                      </div>
                                      <div className="min-w-0 flex-1">
                                        <button
                                          onClick={() => onPreviewFile(f)}
                                          className="block w-full truncate text-left text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent)]"
                                        >
                                          {f.filename}
                                        </button>
                                        <p className="text-[10px] text-[var(--text-muted)]">
                                          {formatBytes(f.size_bytes)} ·{" "}
                                          {isPdf ? "PDF Document" : "Attachment"}
                                        </p>
                                      </div>
                                      <a
                                        href={`/api/files/${f.id}/content?download=1`}
                                        title="Download"
                                        className="shrink-0 rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
                                      >
                                        <Download className="h-4 w-4" />
                                      </a>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Hover (desktop) & tap (mobile) actions */}
                        {!m.deleted_at && !m._localStatus && (
                          <div
                            className={`relative flex shrink-0 items-center gap-0.5 transition ${
                              activeActionMsgId === m.id || reactPickerFor === m.id
                                ? "opacity-100"
                                : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                            }`}
                          >
                            <button
                              onClick={() =>
                                setReactPickerFor(reactPickerFor === m.id ? null : m.id)
                              }
                              title="React"
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                            >
                              <SmilePlus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => setReplyTo(m)}
                              title="Reply"
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                            >
                              <Reply className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => onTogglePin(m.id, !m.is_pinned)}
                              title={m.is_pinned ? "Unpin" : "Pin decision"}
                              className={`flex h-7 w-7 items-center justify-center rounded-full hover:bg-[var(--bg-hover)] ${
                                m.is_pinned
                                  ? "text-amber-500"
                                  : "text-[var(--text-muted)] hover:text-amber-500"
                              }`}
                            >
                              <Pin className="h-3.5 w-3.5" />
                            </button>
                            {(isSelf || currentUser.role === "admin") && (
                              <>
                                {m.body && (
                                  <button
                                    onClick={() => {
                                      setEditing(m);
                                      setText(m.body);
                                      setReplyTo(null);
                                    }}
                                    title="Edit"
                                    className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  onClick={() => onDeleteMessage(m.id)}
                                  title="Delete"
                                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-red-500/12 hover:text-red-500"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}

                            {/* Quick reaction picker popover */}
                            <AnimatePresence>
                              {reactPickerFor === m.id && (
                                <motion.div
                                  initial={{ opacity: 0, scale: 0.9, y: 6 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.9, y: 6 }}
                                  transition={{ duration: 0.16, ease: SMOOTH_EASE }}
                                  className={`absolute bottom-8 z-20 flex items-center gap-0.5 rounded-full border border-[var(--border-color)] bg-[var(--bg-panel)] px-2 py-1 shadow-lg ${
                                    isSelf ? "right-0" : "left-0"
                                  }`}
                                >
                                  {QUICK_REACTIONS.map((emoji) => (
                                    <button
                                      key={emoji}
                                      onClick={() => {
                                        onToggleReaction(m.id, emoji);
                                        setReactPickerFor(null);
                                      }}
                                      className="rounded-full p-1 text-base transition-transform duration-150 hover:scale-125 active:scale-95"
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        )}
                      </div>

                      {/* Reactions row */}
                      {m.reactions.length > 0 && !m.deleted_at && (
                        <div className="mt-1 flex flex-wrap gap-1 px-1">
                          {m.reactions.map((r) => {
                            const mine = r.user_ids.includes(currentUser.id);
                            return (
                              <button
                                key={r.emoji}
                                onClick={() => onToggleReaction(m.id, r.emoji)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-all duration-200 hover:scale-105 active:scale-95 ${
                                  mine
                                    ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                                    : "border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                                }`}
                              >
                                <span>{r.emoji}</span>
                                <span>{r.count}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </motion.div>
                </React.Fragment>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Interface-specific Composer */}
      <div
        className={`px-2.5 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] transition-colors duration-300 sm:px-4 sm:py-2.5 ${
          isWhatsApp
            ? "bg-[#f0f2f5] dark:bg-[#202c33]"
            : isDiscord
              ? "bg-[#f2f3f5] pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:bg-[#313338]"
              : isInstagram
                ? "border-t border-slate-100 bg-white dark:border-zinc-900 dark:bg-black"
                : isTelegram
                  ? "border-t border-slate-200/80 bg-white dark:border-[#1f2936] dark:bg-[#17212b]"
                  : "aura-glass border-t border-[var(--border-color)]"
        }`}
      >
        {/* Smooth collapsible Reply / Edit / Pending File bar */}
        <AnimatePresence>
          {(replyTo || editing || pendingFile) && (
            <motion.div
              {...COLLAPSE_PANEL}
              className="overflow-hidden"
            >
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {editing ? (
                    <Edit3 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                  ) : pendingFile ? (
                    pendingFile.type.startsWith("image/") ? (
                      <ImageIcon className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 shrink-0 text-red-500" />
                    )
                  ) : (
                    <Reply className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                  )}
                  <span className="truncate text-[var(--text-primary)]">
                    {editing
                      ? "Editing message"
                      : pendingFile
                        ? `Ready to upload: ${pendingFile.name} (${formatBytes(pendingFile.size)})`
                        : `Replying to ${replyTo?.author_name}: ${replyTo?.body || "(file)"}`}
                  </span>
                </div>
                <button
                  onClick={() => {
                    setEditing(null);
                    setReplyTo(null);
                    setPendingFile(null);
                    if (editing) setText("");
                  }}
                  className="rounded-full p-0.5 text-[var(--text-muted)] transition-all duration-200 hover:scale-105 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick Capture source tag chips (single horizontal swipeable row on mobile) */}
        <div className="no-scrollbar mb-2 flex items-center gap-1.5 overflow-x-auto whitespace-nowrap text-[11px]">
          <span className="shrink-0 text-[var(--text-muted)]">Tag:</span>
          {(["boss_hub", "messenger", "telegram", "whatsapp"] as SourceTag[]).map((tag) => {
            const active = sourceTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setSourceTag(tag)}
                className={`shrink-0 rounded-full border px-2.5 py-0.5 font-medium transition-all duration-200 ${
                  active
                    ? SOURCE_META[tag].badgeClass
                    : "border-transparent bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {active && <Check className="mr-0.5 inline h-2.5 w-2.5" />}
                {SOURCE_META[tag].label}
              </button>
            );
          })}
        </div>

        {/* Mic permission / error banner */}
        <AnimatePresence>
          {micError && (
            <motion.div
              {...COLLAPSE_PANEL}
              className="overflow-hidden"
            >
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-1.5 text-xs text-red-600 dark:text-red-400">
                <span className="truncate">{micError}</span>
                <button
                  type="button"
                  onClick={() => setMicError(null)}
                  className="shrink-0 rounded-full p-0.5 hover:bg-red-500/15"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Input row OR Live Aura Voice Recorder */}
        {isRecording ? (
          <div className="aura-upload-card flex items-center gap-2.5 rounded-full px-3 py-1.5">
            <button
              type="button"
              onClick={cancelVoiceRecording}
              title="Cancel voice message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-500/12 text-red-500 transition hover:bg-red-500/20 active:scale-95"
            >
              <Trash2 className="h-4 w-4" />
            </button>

            <div className="flex shrink-0 items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
              <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                {Math.floor(recordingSeconds / 60)}:
                {(recordingSeconds % 60).toString().padStart(2, "0")}
              </span>
            </div>

            {/* Live reactive waveform bars */}
            <div className="flex h-7 min-w-0 flex-1 items-center gap-[3px] overflow-hidden px-1">
              {recordingLevels.map((lvl, idx) => (
                <span
                  key={idx}
                  style={{ height: `${lvl}%` }}
                  className="aura-progress-fill flex-1 rounded-full transition-[height] duration-75"
                />
              ))}
            </div>

            <button
              type="button"
              onClick={finishAndSendVoiceRecording}
              title="Send voice message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-sm transition-all duration-200 hover:scale-105 hover:bg-[var(--accent-hover)] active:scale-95"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        ) : isInstagram ? (
          /* Instagram DM Signature Pill Capsule Composer */
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 rounded-full border border-slate-300/90 bg-white px-2 py-1.5 shadow-xs dark:border-zinc-700 dark:bg-black"
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setPendingFile(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach PDF, image, video, or file"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white transition hover:scale-105 active:scale-95"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            <textarea
              rows={1}
              value={text}
              onChange={(e) => handleTextChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={pendingFile ? "Add a note..." : "Message..."}
              className="max-h-24 min-w-0 flex-1 resize-none bg-transparent px-1 py-1 text-[16px] leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none sm:text-sm"
            />

            {!text.trim() && !pendingFile && !editing ? (
              <button
                type="button"
                onClick={startVoiceRecording}
                disabled={uploading}
                title="Record voice message"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-primary)] transition hover:bg-black/5 dark:hover:bg-white/10"
              >
                <Mic className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={(!text.trim() && !pendingFile) || sending || uploading}
                className="shrink-0 rounded-full px-3 py-1 text-sm font-bold text-[#0095f6] transition hover:opacity-80 disabled:opacity-40"
              >
                Send
              </button>
            )}
          </form>
        ) : isDiscord ? (
          /* Discord Sharp Rounded-LG Composer */
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 rounded-lg bg-[#ebedef] px-3 py-2 dark:bg-[#383a40]"
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setPendingFile(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach PDF, image, video, or file"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-500/25 text-[var(--text-primary)] transition hover:bg-[#5865F2] hover:text-white"
            >
              <Paperclip className="h-3.5 w-3.5" />
            </button>

            <textarea
              rows={1}
              value={text}
              onChange={(e) => handleTextChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                pendingFile
                  ? "Add a note..."
                  : `Message #${channel.slug || channel.name}`
              }
              className="max-h-28 min-w-0 flex-1 resize-none bg-transparent py-0.5 text-[16px] leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none sm:text-sm"
            />

            {!text.trim() && !pendingFile && !editing ? (
              <button
                type="button"
                onClick={startVoiceRecording}
                disabled={uploading}
                title="Record voice message"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] transition hover:bg-black/10 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
              >
                <Mic className="h-4.5 w-4.5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={(!text.trim() && !pendingFile) || sending || uploading}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#5865F2] text-white transition hover:bg-[#4752C4] disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </form>
        ) : (
          /* Messenger / Telegram / WhatsApp Composer */
          <form onSubmit={handleSubmit} className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setPendingFile(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach PDF, image, video, or file"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-200 active:scale-95 ${
                isWhatsApp
                  ? "text-slate-600 hover:bg-black/5 dark:text-[#8696a0] dark:hover:bg-white/10"
                  : "bg-[var(--bg-subtle)] text-[var(--accent)] hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--bg-hover)]"
              }`}
            >
              <Paperclip className="h-5 w-5" />
            </button>

            <textarea
              rows={1}
              value={text}
              onChange={(e) => handleTextChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                pendingFile
                  ? "Add a note (optional)..."
                  : isWhatsApp
                    ? "Type a message"
                    : `Message ${channel.name}...`
              }
              className={`max-h-28 min-w-0 flex-1 resize-none px-3.5 py-2.5 text-[16px] leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-all duration-200 sm:text-sm ${
                isWhatsApp
                  ? "rounded-full bg-white shadow-xs dark:bg-[#2a3942]"
                  : "rounded-2xl bg-[var(--bg-subtle)] focus:ring-2 focus:ring-[var(--accent)]/40"
              }`}
            />

            {!text.trim() && !pendingFile && !editing ? (
              <button
                type="button"
                onClick={startVoiceRecording}
                disabled={uploading}
                title="Record voice message"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-200 active:scale-95 disabled:opacity-40 ${
                  isWhatsApp
                    ? "bg-[#00a884] text-white shadow-sm hover:bg-[#008f70]"
                    : "bg-[var(--bg-subtle)] text-[var(--accent)] hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--accent-soft)]"
                }`}
              >
                <Mic className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={(!text.trim() && !pendingFile) || sending || uploading}
                title="Send"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition-all duration-200 active:scale-95 disabled:opacity-40 ${
                  isWhatsApp
                    ? "bg-[#00a884] hover:bg-[#008f70]"
                    : "bg-[var(--accent)] hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--accent-hover)]"
                }`}
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </form>
        )}
      </div>
    </main>
  );
};
