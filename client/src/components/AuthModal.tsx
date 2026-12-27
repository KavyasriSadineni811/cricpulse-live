import { useState, type FormEvent } from "react";
import { X } from "lucide-react";

interface AuthModalProps {
  onClose: () => void;
  onSubmit: (mode: "login" | "signup", values: { email: string; password: string; username?: string }) => Promise<void>;
}

export function AuthModal({ onClose, onSubmit }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await onSubmit(mode, { email, password, ...(mode === "signup" ? { username } : {}) });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-royal-950/60 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section role="dialog" aria-modal="true" aria-labelledby="auth-title" className="w-full max-w-md rounded-[26px] bg-white p-5 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-600">CricPulse fan account</p>
            <h2 id="auth-title" className="mt-1 text-xl font-black text-royal-950">{mode === "login" ? "Welcome back" : "Join the stands"}</h2>
          </div>
          <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close dialog"><X size={18} /></button>
        </div>
        <form className="mt-5 space-y-3" onSubmit={(event) => void submit(event)}>
          {mode === "signup" ? (
            <label className="block text-xs font-bold text-slate-600">Fan name
              <input className="form-control mt-1.5" required minLength={2} maxLength={40} value={username} onChange={(event) => setUsername(event.target.value)} placeholder="How fans know you" />
            </label>
          ) : null}
          <label className="block text-xs font-bold text-slate-600">Email
            <input className="form-control mt-1.5" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="fan@example.com" />
          </label>
          <label className="block text-xs font-bold text-slate-600">Password
            <input className="form-control mt-1.5" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "signup" ? 8 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === "signup" ? "At least 8 characters" : "Your password"} />
          </label>
          {error ? <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">{error}</p> : null}
          <button className="primary-button w-full" type="submit" disabled={loading}>{loading ? "One moment…" : mode === "login" ? "Sign in" : "Create account"}</button>
        </form>
        <p className="mt-4 text-center text-xs text-slate-500">
          {mode === "login" ? "New to CricPulse?" : "Already have an account?"}{" "}
          <button type="button" className="font-extrabold text-royal-800 hover:text-amber-700" onClick={() => {
            setMode(mode === "login" ? "signup" : "login");
            setError("");
          }}>{mode === "login" ? "Create an account" : "Sign in"}</button>
        </p>
      </section>
    </div>
  );
}
