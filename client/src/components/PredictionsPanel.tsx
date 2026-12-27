import { useEffect, useMemo, useState } from "react";
import { Check, LockKeyhole, Sparkles, Trophy } from "lucide-react";
import type { Ball, LeaderboardEntry, Match, User } from "../types";

type RunBucket = "0-5" | "6-10" | "11+";
interface OverPick {
  matchId: string;
  innings: number;
  over: number;
  userId: string;
  username: string;
  bucket: RunBucket;
  winner: string;
  createdAt: string;
}
const pickKey = "cricpulse.over-picks.v1";
const bucketRuns: Record<RunBucket, number> = { "0-5": 2, "6-10": 8, "11+": 13 };

function readPicks(): OverPick[] {
  try {
    return JSON.parse(localStorage.getItem(pickKey) ?? "[]") as OverPick[];
  } catch {
    return [];
  }
}

interface PredictionsPanelProps {
  match: Match;
  balls: Ball[];
  user: User | null;
  leaderboard: LeaderboardEntry[];
  onAuth: () => void;
  onSubmit: (winner: string, runs: number) => Promise<void>;
}

export function PredictionsPanel({ match, balls, user, leaderboard, onAuth, onSubmit }: PredictionsPanelProps) {
  const [picks, setPicks] = useState<OverPick[]>(readPicks);
  const [bucket, setBucket] = useState<RunBucket | null>(null);
  const [winner, setWinner] = useState(match.homeCode);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    const update = () => setPicks(readPicks());
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, []);

  const overToPredict = match.legalBalls === 0 || match.legalBalls % 6 === 0
    ? Math.floor(match.legalBalls / 6) + 1
    : Math.floor(match.legalBalls / 6) + 2;
  const locked = match.status === "completed" ||
    balls.some((ball) => ball.innings === match.innings && ball.over === overToPredict);
  const existingPick = picks.find((pick) =>
    pick.matchId === match.id && pick.innings === match.innings && pick.over === overToPredict && pick.userId === user?.id);

  const ranked = useMemo(() => {
    const localCounts = new Map<string, { username: string; count: number }>();
    for (const pick of picks.filter((item) => item.matchId === match.id)) {
      const current = localCounts.get(pick.userId) ?? { username: pick.username, count: 0 };
      current.count += 1;
      localCounts.set(pick.userId, current);
    }
    const entries = new Map(leaderboard.map((entry) => [entry.userId, { ...entry, picks: 0 }]));
    for (const [userId, local] of localCounts) {
      const current = entries.get(userId) ?? { userId, username: local.username, points: 0, picks: 0 };
      current.picks = local.count;
      entries.set(userId, current);
    }
    return [...entries.values()].sort((a, b) => b.points - a.points || b.picks - a.picks || a.username.localeCompare(b.username));
  }, [leaderboard, match.id, picks]);

  const submit = async () => {
    if (!user) {
      onAuth();
      return;
    }
    if (!bucket || locked || existingPick) return;
    setSubmitting(true);
    setFeedback("");
    try {
      await onSubmit(winner, bucketRuns[bucket]);
      const saved = [...picks, {
        matchId: match.id, innings: match.innings, over: overToPredict,
        userId: user.id, username: user.username, bucket, winner, createdAt: new Date().toISOString(),
      }];
      localStorage.setItem(pickKey, JSON.stringify(saved.slice(-500)));
      setPicks(saved);
      setFeedback("Pick locked in. Good luck!");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not save your pick.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1.05fr_.95fr]">
      <section className="panel-card">
        <div className="panel-heading">
          <div>
            <h2 className="panel-title">Over predictions</h2>
            <p className="panel-subtitle">Pick the runs bucket before the next over starts</p>
          </div>
          <span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-amber-600"><Sparkles size={18} /></span>
        </div>

        <div className="mb-4 flex items-center justify-between rounded-xl bg-blue-50 px-4 py-3">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-blue-500">Next unlocked over</p>
            <p className="mt-0.5 text-sm font-black text-royal-900">Innings {match.innings} · Over {overToPredict}</p>
          </div>
          {locked || existingPick ? (
            <span className="flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-1 text-[10px] font-extrabold text-slate-600"><LockKeyhole size={12} /> Locked</span>
          ) : (
            <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-extrabold text-emerald-700">Picks open</span>
          )}
        </div>
        <p className="mb-2.5 text-xs font-bold text-slate-600">How many runs will this over produce?</p>
        <div className="grid grid-cols-3 gap-2">
          {(["0-5", "6-10", "11+"] as RunBucket[]).map((choice) => (
            <button
              key={choice}
              type="button"
              onClick={() => setBucket(choice)}
              disabled={locked || Boolean(existingPick)}
              className={`rounded-xl border px-2 py-3 text-center transition ${bucket === choice ? "border-amber-400 bg-amber-50 text-amber-900 shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-blue-200"} disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <span className="block text-lg font-black">{choice}</span>
              <span className="text-[9px] font-bold uppercase tracking-wider opacity-65">runs</span>
            </button>
          ))}
        </div>
        <label className="mt-4 block text-xs font-bold text-slate-600" htmlFor="winner-prediction">Match winner</label>
        <select id="winner-prediction" className="form-control mt-1.5" value={winner} onChange={(event) => setWinner(event.target.value)} disabled={locked || Boolean(existingPick)}>
          <option value={match.homeCode}>{match.homeTeam} ({match.homeCode})</option>
          <option value={match.awayCode}>{match.awayTeam} ({match.awayCode})</option>
        </select>
        {existingPick ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-800">
            <Check size={15} className="mt-0.5 shrink-0" /> Duplicate prevented — your {existingPick.bucket} run pick for over {existingPick.over} is locked.
          </div>
        ) : null}
        {feedback ? <p role="status" className="mt-3 text-xs font-semibold text-blue-800">{feedback}</p> : null}
        <button type="button" onClick={() => void submit()} disabled={!bucket || locked || Boolean(existingPick) || submitting} className="primary-button mt-4 w-full">
          {user ? submitting ? "Saving pick…" : "Lock in my prediction" : "Sign in to predict"}
        </button>
        <p className="mt-2 text-center text-[10px] text-slate-400">Predictions lock as soon as the first ball of that over is bowled.</p>
      </section>

      <section className="panel-card">
        <div className="panel-heading">
          <div>
            <h2 className="panel-title">Fan leaderboard</h2>
            <p className="panel-subtitle">Match points and your saved over picks</p>
          </div>
          <Trophy size={20} className="text-amber-500" />
        </div>
        {ranked.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-100 text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
                <th className="pb-2.5">Rank · fan</th><th className="pb-2.5 text-right">Over picks</th><th className="pb-2.5 text-right">Points</th>
              </tr></thead>
              <tbody>{ranked.slice(0, 8).map((entry, index) => (
                <tr key={entry.userId} className="border-b border-slate-50 last:border-0">
                  <td className="py-3 font-bold text-slate-700"><span className={`mr-2 inline-grid size-6 place-items-center rounded-lg text-[10px] ${index === 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"}`}>{String(index + 1).padStart(2, "0")}</span>{entry.username}</td>
                  <td className="py-3 text-right font-semibold text-slate-500">{entry.picks}</td>
                  <td className="py-3 text-right font-black text-royal-800">{entry.points}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state min-h-48">
            <span className="empty-icon"><Trophy size={19} /></span>
            <p className="text-sm font-bold text-slate-700">Your name could be first</p>
            <p className="mt-1 text-xs text-slate-400">Make a pick to join the live fan rankings.</p>
          </div>
        )}
        <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-[10px] leading-relaxed text-blue-800">
          Exact winner predictions score on completion. Over picks stay on this device and appear as live activity.
        </div>
      </section>
    </div>
  );
}
