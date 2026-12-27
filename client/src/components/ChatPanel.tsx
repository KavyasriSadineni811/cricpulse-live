import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send, ShieldCheck, Smile } from "lucide-react";
import type { FanMessage, User } from "../types";

interface ChatPanelProps {
  messages: FanMessage[];
  user: User | null;
  onAuth: () => void;
  onSend: (message: string) => Promise<void>;
}

export function ChatPanel({ messages, user, onAuth, onSend }: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState("");
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(Date.now());
  const sentAt = useRef<number[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const countDown = Math.max(0, 5 - sentAt.current.filter((time) => now - time < 10_000).length);

  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), [messages.length]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    if (!user) {
      onAuth();
      return;
    }
    const now = Date.now();
    sentAt.current = sentAt.current.filter((time) => now - time < 10_000);
    if (sentAt.current.length >= 5) {
      setFeedback("Slow down — chat allows 5 messages every 10 seconds.");
      return;
    }
    sentAt.current.push(now);
    setSending(true);
    setFeedback("");
    try {
      await onSend(text);
      setDraft("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Message could not be sent.";
      setFeedback(message.includes("422") || message.toLowerCase().includes("moderation")
        ? "That message didn’t pass chat moderation (422). Try a different message."
        : message.includes("429") || message.toLowerCase().includes("rate limit")
          ? "Chat is moving fast — 5 messages per 10 seconds. Please wait a moment."
          : message);
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="panel-card">
      <div className="panel-heading">
        <div>
          <h2 className="panel-title">Stands chat</h2>
          <p className="panel-subtitle">Real-time fan reactions · Be kind, keep it cricket</p>
        </div>
        <span className="grid size-10 place-items-center rounded-xl bg-blue-50 text-royal-700"><MessageCircle size={18} /></span>
      </div>
      <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2.5 text-[10px] font-semibold text-emerald-800">
        <ShieldCheck size={15} /> Moderated chat · 5 messages per 10 seconds
      </div>
      <div className="chat-scroll mb-4 flex min-h-56 max-h-[440px] flex-col gap-3 overflow-y-auto rounded-2xl bg-slate-50 p-3 sm:p-4">
        {messages.length ? messages.map((message) => (
          <article key={message.id} className="flex gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-royal-100 text-[10px] font-black text-royal-800">{message.username.slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-slate-100 bg-white px-3 py-2.5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-extrabold text-slate-800">{message.username}</span>
                <time className="shrink-0 text-[9px] text-slate-400">{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
              </div>
              <p className="mt-1 break-words text-xs leading-relaxed text-slate-600">{message.message}</p>
            </div>
          </article>
        )) : (
          <div className="m-auto text-center">
            <span className="mx-auto grid size-10 place-items-center rounded-xl bg-white text-slate-400 shadow-sm"><Smile size={19} /></span>
            <p className="mt-2 text-xs font-bold text-slate-600">The stands are warming up</p>
            <p className="mt-1 text-[10px] text-slate-400">Send the first cheer of the match.</p>
          </div>
        )}
        <div ref={endRef} />
      </div>
      {feedback ? <div role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800">{feedback}</div> : null}
      <form className="flex gap-2" onSubmit={(event) => void submit(event)}>
        <input
          className="form-control min-w-0"
          value={draft}
          maxLength={500}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={user ? "Share a match-day thought…" : "Sign in to join the chat"}
          aria-label="Chat message"
        />
        <button className="grid size-11 shrink-0 place-items-center rounded-xl bg-royal-800 text-white transition hover:bg-royal-700 disabled:cursor-not-allowed disabled:opacity-50" disabled={!draft.trim() || sending} type="submit" aria-label="Send message">
          <Send size={16} />
        </button>
      </form>
      <p className="mt-2 text-right text-[9px] text-slate-400">{draft.length}/500 · {countDown} sends available</p>
    </section>
  );
}
