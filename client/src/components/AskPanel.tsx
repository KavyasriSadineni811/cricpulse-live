import { useState, type FormEvent } from "react";
import { AudioLines, Bot, LoaderCircle, Mic, MicOff, Send, Sparkles } from "lucide-react";
import type { AskResponse } from "../types";

interface AskPanelProps {
  onAsk: (question: string) => Promise<AskResponse>;
}

export function AskPanel({ onAsk }: AskPanelProps) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AskResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!question.trim() || loading) return;
    setLoading(true);
    setError("");
    try {
      setAnswer(await onAsk(question.trim()));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The match assistant is unavailable.");
    } finally {
      setLoading(false);
    }
  };

  const startVoiceAsk = () => {
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition) {
      setError("Voice input isn’t available in this browser. You can still type your question.");
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {
        setQuestion(transcript);
        setListening(false);
      }
    };
    recognition.onerror = () => {
      setError("Couldn’t hear that clearly. Try again or type your question.");
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    setError("");
    setListening(true);
    recognition.start();
  };

  return (
    <section className="panel-card">
      <div className="panel-heading">
        <div>
          <h2 className="panel-title">Ask the match</h2>
          <p className="panel-subtitle">A grounded cricket co-pilot, powered by live scorecard stats</p>
        </div>
        <span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-amber-600"><Bot size={19} /></span>
      </div>

      <div className="mb-5 rounded-2xl bg-gradient-to-br from-royal-900 to-royal-800 p-4 text-white sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-300 text-royal-950"><Sparkles size={17} /></span>
          <div>
            <p className="text-sm font-extrabold">Answers stay inside the scorecard</p>
            <p className="mt-1 text-xs leading-relaxed text-blue-100/70">Ask about the score, chase, boundaries, or wickets. The assistant uses current match stats and refuses when the data can’t support an answer.</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {["What’s the run rate?", "How many wickets have fallen?", "What’s the target?"].map((suggestion) => (
            <button type="button" key={suggestion} className="rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-[10px] font-semibold text-blue-50 transition hover:bg-white/15" onClick={() => setQuestion(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>
      </div>

      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => void submit(event)}>
        <label className="sr-only" htmlFor="match-question">Ask a question about this match</label>
        <input
          id="match-question"
          className="form-control min-w-0 flex-1"
          value={question}
          maxLength={500}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="e.g. How many runs are needed to win?"
        />
        <div className="flex gap-2">
          <button type="button" onClick={startVoiceAsk} className={`grid size-11 shrink-0 place-items-center rounded-xl border transition ${listening ? "border-rose-200 bg-rose-50 text-rose-600" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`} aria-label={listening ? "Listening" : "Ask by voice"} title="Voice ask">
            {listening ? <MicOff size={17} /> : <Mic size={17} />}
          </button>
          <button type="submit" disabled={!question.trim() || loading} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-royal-800 px-4 text-xs font-extrabold text-white transition hover:bg-royal-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none">
            {loading ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={14} />}
            Ask AI
          </button>
        </div>
      </form>
      {listening ? <p className="mt-2 flex items-center gap-1.5 text-[10px] font-semibold text-rose-600"><AudioLines size={13} className="animate-pulse" /> Listening… speak your question</p> : null}
      {error ? <div role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{error}</div> : null}

      {answer ? (
        <article className="mt-5 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-royal-800"><Bot size={14} /> Match assistant</span>
            <span className={`rounded-full px-2 py-1 text-[9px] font-extrabold uppercase ${answer.source === "gemini" ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
              {answer.source === "gemini" ? "AI grounded" : "Refusal fallback"}
            </span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-700">{answer.answer}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(answer.stats).filter(([, value]) => value !== null).slice(1, 6).map(([label, value]) => (
              <span key={label} className="rounded-lg bg-white px-2.5 py-1.5 text-[9px] font-bold text-slate-500 shadow-sm">
                {label.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)} <b className="text-royal-800">{value}</b>
              </span>
            ))}
          </div>
        </article>
      ) : (
        <div className="empty-state min-h-32">
          <span className="empty-icon"><Bot size={20} /></span>
          <p className="text-xs font-semibold text-slate-500">Your match-side answer will appear here.</p>
        </div>
      )}
    </section>
  );
}
