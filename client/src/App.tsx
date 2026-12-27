import { useEffect, useState } from "react";
import { Heart, Radio, ShieldCheck } from "lucide-react";
import { authenticate, queuePrediction, savePrediction } from "./api";
import { AskPanel } from "./components/AskPanel";
import { AuthModal } from "./components/AuthModal";
import { ChatPanel } from "./components/ChatPanel";
import { Header } from "./components/Header";
import { LiveFeed } from "./components/LiveFeed";
import { MatchTabs, type TabId } from "./components/MatchTabs";
import { PredictionsPanel } from "./components/PredictionsPanel";
import { Scoreboard } from "./components/Scoreboard";
import { useLiveMatch } from "./hooks/useLiveMatch";
import { ApiError, type User } from "./types";

const USER_KEY = "cricpulse.auth.v1";
interface SavedAuth {
  token: string;
  user: User;
}

function readAuth(): SavedAuth | null {
  try {
    const saved = localStorage.getItem(USER_KEY);
    return saved ? JSON.parse(saved) as SavedAuth : null;
  } catch {
    return null;
  }
}

export default function App() {
  const live = useLiveMatch();
  const [tab, setTab] = useState<TabId>("live");
  const [auth, setAuth] = useState<SavedAuth | null>(readAuth);
  const [showAuth, setShowAuth] = useState(false);
  const [notificationEnabled, setNotificationEnabled] = useState(
    typeof Notification !== "undefined" && Notification.permission === "granted",
  );
  const [toast, setToast] = useState("");

  useEffect(() => {
    live.setWicketHandler((ball) => {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      const title = `${ball.batter} is out!`;
      const options = {
        body: `${live.match.homeCode} vs ${live.match.awayCode} · ${ball.over}.${ball.ball} ov · ${ball.commentary}`,
        icon: "/cricket-ball.svg",
        badge: "/cricket-ball.svg",
        tag: `wicket-${ball.matchId}-${ball.seq}`,
      };
      if ("serviceWorker" in navigator) {
        void navigator.serviceWorker.getRegistration().then((registration) => {
          if (registration) void registration.showNotification(title, options);
          else new Notification(title, options);
        });
      } else {
        new Notification(title, options);
      }
    });
  }, [live.match.awayCode, live.match.homeCode, live.setWicketHandler]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const toggleNotifications = async () => {
    if (!("Notification" in window)) {
      setToast("This browser does not support wicket notifications.");
      return;
    }
    if (Notification.permission === "granted") {
      setNotificationEnabled(true);
      setToast("Wicket alerts are on for this browser.");
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationEnabled(permission === "granted");
    setToast(permission === "granted" ? "Wicket alerts enabled." : "Allow notifications in browser settings to get wicket alerts.");
  };

  const handleAuth = async (
    mode: "login" | "signup",
    values: { email: string; password: string; username?: string },
  ) => {
    const result = await authenticate(mode, values);
    const saved = { token: result.token, user: result.user };
    localStorage.setItem(USER_KEY, JSON.stringify(saved));
    setAuth(saved);
    setShowAuth(false);
    setToast(`Welcome${result.user.username ? `, ${result.user.username}` : ""}!`);
  };

  const handlePrediction = async (winner: string, runs: number) => {
    if (!auth) {
      setShowAuth(true);
      throw new Error("Sign in to save your prediction.");
    }
    try {
      await savePrediction(auth.token, winner, runs);
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        queuePrediction({ token: auth.token, winner, totalRuns: runs });
        setToast("Saved on this device. We’ll sync your prediction when you’re back online.");
        return;
      }
      throw error;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Header
        connected={live.connected}
        serverOnline={live.serverOnline}
        user={auth?.user ?? null}
        notificationEnabled={notificationEnabled}
        onNotifications={() => void toggleNotifications()}
        onAuth={() => setShowAuth(true)}
        onLogout={() => {
          localStorage.removeItem(USER_KEY);
          setAuth(null);
          setToast("You’ve signed out.");
        }}
      />
      <main className="mx-auto max-w-7xl px-4 pb-14 sm:px-6">
        <div className="flex items-center justify-between gap-3 pb-3 pt-5 sm:pt-7">
          <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 sm:text-xs">
            <span>CRICPULSE</span><span className="text-slate-300">/</span><span className="text-royal-800">LIVE MATCH CENTER</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-wider text-slate-500 sm:text-[10px]">
            <span className="size-1.5 rounded-full bg-rose-500" /> IPL · LIVE
          </span>
        </div>
        {!live.serverOnline ? (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-900 sm:px-4">
            <span><b>Offline mode.</b> Showing saved match data; predictions can be queued on this device.</span>
            <button type="button" className="shrink-0 font-extrabold underline underline-offset-2" onClick={() => void live.refresh()}>Retry</button>
          </div>
        ) : null}
        <Scoreboard match={live.match} summary={live.summary} onRefresh={() => void live.refresh()} />
        <MatchTabs active={tab} onChange={setTab} />

        <div className="pb-8 pt-5">
          {tab === "live" ? (
            <div className="grid gap-4 lg:grid-cols-[1.4fr_.6fr]">
              <LiveFeed balls={live.balls} connected={live.connected} />
              <aside className="space-y-4">
                <section className="panel-card">
                  <div className="panel-heading">
                    <div><h2 className="panel-title">Match pulse</h2><p className="panel-subtitle">A quick read of the live innings</p></div>
                    <span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-amber-600"><Radio size={18} /></span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <MiniStat label="Deliveries" value={String(live.match.legalBalls)} />
                    <MiniStat label="Boundaries" value={String(live.balls.filter((ball) => ball.runs === 4 || ball.runs === 6).length)} />
                    <MiniStat label="Wickets" value={String(live.match.wickets)} />
                    <MiniStat label="Current rate" value={live.match.legalBalls ? (live.match.score / (live.match.legalBalls / 6)).toFixed(2) : "0.00"} />
                  </div>
                </section>
                <section className="rounded-2xl bg-royal-900 p-4 text-white">
                  <div className="flex items-center gap-2 text-amber-300"><ShieldCheck size={16} /><span className="text-xs font-extrabold">Fair play, always</span></div>
                  <p className="mt-2 text-[11px] leading-relaxed text-blue-100/70">Predictions lock at over start. Chat is rate-limited and moderated to keep this a great place to follow cricket.</p>
                </section>
              </aside>
            </div>
          ) : null}
          {tab === "predictions" ? (
            <PredictionsPanel
              match={live.match}
              balls={live.balls}
              user={auth?.user ?? null}
              leaderboard={live.leaderboard}
              onAuth={() => setShowAuth(true)}
              onSubmit={handlePrediction}
            />
          ) : null}
          {tab === "chat" ? (
            <div className="mx-auto max-w-3xl">
              <ChatPanel
                messages={live.chats}
                user={auth?.user ?? null}
                onAuth={() => setShowAuth(true)}
                onSend={(message) => auth
                  ? live.postChat(auth.token, message)
                  : Promise.reject(new Error("Sign in to join the chat."))}
              />
            </div>
          ) : null}
          {tab === "ask" ? (
            <div className="mx-auto max-w-3xl"><AskPanel onAsk={live.ask} /></div>
          ) : null}
        </div>
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-[10px] text-slate-400 sm:flex-row sm:px-6">
          <span className="font-bold text-slate-500">CRICPULSE LIVE <span className="font-normal">· MI vs CSK</span></span>
          <span className="flex items-center gap-1">Made for cricket nights <Heart size={11} className="fill-amber-400 text-amber-400" /> Score data can be delayed</span>
        </div>
      </footer>

      {showAuth ? <AuthModal onClose={() => setShowAuth(false)} onSubmit={handleAuth} /> : null}
      {toast ? <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-royal-950 px-4 py-3 text-center text-xs font-bold text-white shadow-xl">{toast}</div> : null}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-3">
      <p className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-1 text-lg font-black tracking-tight text-royal-900">{value}</p>
    </div>
  );
}
