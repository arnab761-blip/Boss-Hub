import React, { useState } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import { CHANNEL_COLORS } from "../lib/api";
import { MODAL_BACKDROP, MODAL_CARD } from "../lib/motion";

interface NewChannelModalProps {
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    description: string;
    kind: "channel" | "dm";
    color: string;
  }) => Promise<void>;
}

export const NewChannelModal: React.FC<NewChannelModalProps> = ({ onClose, onCreate }) => {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"channel" | "dm">("channel");
  const [color, setColor] = useState(CHANNEL_COLORS[0]);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onCreate({ name: name.trim(), description: description.trim(), kind, color });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.div
      {...MODAL_BACKDROP}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <motion.form
        {...MODAL_CARD}
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-t-3xl border border-[var(--border-color)] bg-[var(--bg-panel-solid)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            New Project Channel
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
            Project / Chat Name
          </label>
          <input
            autoFocus
            required
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Client Website Redesign"
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] px-3 py-2.5 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:py-2 sm:text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
            Short Description
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What PDFs and decisions live here?"
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] px-3 py-2.5 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:py-2 sm:text-sm"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
            Type
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setKind("channel")}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                kind === "channel"
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
              }`}
            >
              # Project Channel
            </button>
            <button
              type="button"
              onClick={() => setKind("dm")}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                kind === "dm"
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
              }`}
            >
              Direct / Topic Chat
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
            Color
          </label>
          <div className="flex items-center gap-2">
            {CHANNEL_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-7 w-7 rounded-full transition ${
                  color === c ? "ring-2 ring-offset-2 ring-[var(--accent)]" : "opacity-80 hover:opacity-100"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim() || saving}
            className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:scale-105 hover:bg-[var(--accent-hover)] active:scale-95 disabled:opacity-50"
          >
            {saving ? "Creating..." : "Create Project"}
          </button>
        </div>
      </motion.form>
    </motion.div>
  );
};
