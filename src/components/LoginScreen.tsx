import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Copy,
  FileText,
  Lock,
  Moon,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import type { AuthStatus, User } from "../lib/api";
import { api } from "../lib/api";
import { COLLAPSE_PANEL, PAGE_TRANSITION, SMOOTH_EASE } from "../lib/motion";

interface LoginScreenProps {
  status: AuthStatus | null;
  authError: string | null;
  deniedEmail: string | null;
  darkMode: boolean;
  onToggleTheme: () => void;
  onLoggedIn: (user: User) => void;
}

const ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    "Google OAuth credentials are not added yet on this server. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable Login with Google.",
  not_allowed:
    "This Google account is not yet invited to this private workspace. Ask an admin to add your Gmail in Settings → Members.",
  state_expired: "Login session expired. Please try again.",
  email_not_verified: "Your Google email address must be verified to sign in.",
  token_exchange_failed: "Google sign-in could not be completed. Check your OAuth redirect URI.",
};

export const LoginScreen: React.FC<LoginScreenProps> = ({
  status,
  authError,
  deniedEmail,
  darkMode,
  onToggleTheme,
  onLoggedIn,
}) => {
  const [devLoading, setDevLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const displayError =
    error ||
    (authError
      ? ERROR_MESSAGES[authError] || `Sign-in failed: ${authError}`
      : null);

  async function handleDevLogin(email: string, name: string, role: "admin" | "member") {
    setDevLoading(email);
    setError(null);
    try {
      const res = await api<{ user: User }>("/api/auth/dev-login", {
        method: "POST",
        body: JSON.stringify({ email, name, role }),
      });
      onLoggedIn(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in locally.");
    } finally {
      setDevLoading(null);
    }
  }

  function copyCallback() {
    if (!status?.callbackUrl) return;
    navigator.clipboard.writeText(status.callbackUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="aura-canvas relative flex min-h-[100dvh] flex-col items-center justify-center overflow-x-clip px-3 py-6 sm:px-4 sm:py-10">
      {/* Subtle ambient blobs */}
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-[#0084FF]/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-violet-500/15 blur-3xl" />

      {/* Theme toggle */}
      <button
        onClick={onToggleTheme}
        title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
        className="absolute right-5 top-5 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-panel)] text-[var(--text-secondary)] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
      >
        {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <motion.div
        {...PAGE_TRANSITION}
        className="relative z-10 grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--bg-panel)] shadow-[var(--shadow-md)] transition-colors duration-300 md:grid-cols-12"
      >
        {/* Left brand showcase (compact below login on mobile so Google button is visible immediately) */}
        <div className="order-2 flex flex-col justify-between bg-gradient-to-br from-[#0084FF] via-[#0066FF] to-[#6D28D9] p-6 text-white md:order-1 md:col-span-6 md:p-10">
          <div>
            <div className="mb-8 inline-flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-sm ring-1 ring-white/25">
                <img src="/icon.svg" alt="Boss Hub" className="h-9 w-9" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight">
                  {status?.workspaceName || "Boss Hub"}
                </h1>
                <p className="text-xs text-white/80">Private Project Chat & File Vault</p>
              </div>
            </div>

            <h2 className="text-2xl font-semibold leading-snug md:text-3xl">
              এক জায়গায় সব বসিং, চ্যাট আর PDF ফাইল।
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-white/85">
              Messenger, Telegram আর WhatsApp-এ ফাইল হারিয়ে যাওয়ার ঝামেলা শেষ। প্রতিটি প্রজেক্টের
              জন্য আলাদা চ্যানেল, রিয়েল-টাইম চ্যাট আর সেন্ট্রাল ফাইল ভল্ট।
            </p>
          </div>

          <div className="mt-8 space-y-3 text-sm">
            <div className="flex items-center gap-3 rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-xs">
              <FileText className="h-4 w-4 shrink-0 text-sky-200" />
              <span>Central PDF & File Vault — ২ সেকেন্ডে খুঁজে নিন</span>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-xs">
              <Search className="h-4 w-4 shrink-0 text-sky-200" />
              <span>Global search across chats, pins & source tags</span>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-xs">
              <ShieldCheck className="h-4 w-4 shrink-0 text-sky-200" />
              <span>Invite-only Google login — ready to scale later</span>
            </div>
          </div>
        </div>

        {/* Right login card (shown first on mobile!) */}
        <div className="order-1 flex flex-col justify-center p-6 md:order-2 md:col-span-6 md:p-10">
          <div className="mb-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-medium text-[var(--accent)]">
              <Lock className="h-3 w-3" />
              {status?.allowPublicSignup ? "Open Workspace" : "Private Invite-Only"}
            </span>
            <h3 className="mt-3 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Welcome back
            </h3>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Continue with your Google account to enter Boss Hub.
            </p>
          </div>

          <AnimatePresence>
            {displayError && (
              <motion.div
                {...COLLAPSE_PANEL}
                className="mb-5 overflow-hidden rounded-xl border border-red-500/25 bg-red-500/10 text-xs leading-relaxed text-red-600 dark:text-red-400"
              >
                <div className="p-3.5">
                  <p className="font-medium">{displayError}</p>
                  {deniedEmail && (
                    <p className="mt-1 opacity-85">Attempted account: {deniedEmail}</p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Primary Google OAuth button */}
          <motion.a
            whileHover={{ y: -2, scale: 1.01 }}
            whileTap={{ scale: 0.985 }}
            transition={{ duration: 0.18, ease: SMOOTH_EASE }}
            href="/api/auth/google"
            className={`flex w-full items-center justify-center gap-3 rounded-xl border border-[var(--border-color)] bg-white px-4 py-3 text-sm font-semibold text-zinc-800 shadow-sm transition-colors duration-200 hover:bg-zinc-50 dark:bg-zinc-100 dark:hover:bg-white ${
              status && !status.googleConfigured ? "opacity-75" : ""
            }`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            Continue with Google
          </motion.a>

          {/* Show setup info if Google OAuth secrets aren't added yet */}
          <AnimatePresence>
            {status && !status.googleConfigured && (
              <motion.div
                {...COLLAPSE_PANEL}
                className="mt-4 overflow-hidden rounded-xl border border-amber-500/25 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300"
              >
                <div className="p-3.5">
                  <p className="font-semibold">Google OAuth Setup Needed</p>
                  <p className="mt-1 opacity-90">
                    Add <code className="font-mono">GOOGLE_CLIENT_ID</code> and{" "}
                    <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in Cloudflare Worker
                    Secrets (or <code className="font-mono">.dev.vars</code> locally) with this
                    redirect URI:
                  </p>
                  <div className="mt-2 flex items-center gap-2 rounded-lg bg-black/5 px-2.5 py-1.5 dark:bg-white/5">
                    <code className="truncate font-mono text-[11px] flex-1">
                      {status.callbackUrl}
                    </code>
                    <button
                      type="button"
                      onClick={copyCallback}
                      className="shrink-0 rounded p-1 transition-all duration-200 hover:scale-105 hover:bg-black/10 dark:hover:bg-white/10"
                      title="Copy Redirect URI"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Localhost-only preview login */}
          {status?.devLoginEnabled && (
            <div className="mt-6 border-t border-[var(--border-color)] pt-5">
              <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Localhost Quick Test (disabled in production)</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={devLoading !== null}
                  onClick={() => handleDevLogin("arnab.rts761@gmail.com", "Arnab", "admin")}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.02] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                >
                  {devLoading === "arnab.rts761@gmail.com" ? "Signing in..." : "Enter as Arnab"}
                </button>
                <button
                  type="button"
                  disabled={devLoading !== null}
                  onClick={() => handleDevLogin("rafi.boss@local.test", "Rafi Boss", "admin")}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.02] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                >
                  {devLoading === "rafi.boss@local.test" ? "Signing in..." : "Enter as Rafi Boss"}
                </button>
              </div>
            </div>
          )}

          <p className="mt-6 text-center text-[11px] text-[var(--text-muted)]">
            Protected with HttpOnly server sessions on Cloudflare D1 &amp; Durable Objects.
          </p>
        </div>
      </motion.div>
    </div>
  );
};
