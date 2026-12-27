import { Activity, CircleDot, Flame, Sparkles } from "lucide-react";
import type { Ball } from "../types";

export function LiveFeed({ balls, connected }: { balls: Ball[]; connected: boolean }) {
  const recent = [...balls].reverse();
  return (
    <section className="panel-card">
      <div className="panel-heading">
        <div>
          <h2 className="panel-title">Ball-by-ball</h2>
          <p className="panel-subtitle">Every delivery, with live AI commentary</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold text-emerald-700">
          <span className={`size-1.5 rounded-full ${connected ? "bg-emerald-500 animate-pulse" : "bg-slate-300"}`} />
          {connected ? "LIVE" : "WAITING"}
        </span>
      </div>
      {recent.length ? (
        <ol className="divide-y divide-slate-100">
          {recent.map((ball) => (
            <li key={`${ball.matchId}-${ball.seq}`} className="flex gap-3 py-4 first:pt-1">
              <div className="relative flex w-10 shrink-0 justify-center">
                <span className={`z-10 grid size-9 place-items-center rounded-xl text-xs font-black ${ball.wicket ? "bg-rose-100 text-rose-700" : ball.runs >= 4 ? "bg-amber-100 text-amber-800" : "bg-blue-50 text-royal-800"}`}>
                  {ball.wicket ? "W" : ball.runs}
                </span>
                <span className="absolute bottom-[-18px] top-8 w-px bg-slate-100 last:hidden" />
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">{ball.over}.{ball.ball} ov</span>
                  {ball.wicket ? <span className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-rose-600"><Flame size={12} /> Wicket</span> : null}
                </div>
                <p className="mt-1 text-sm font-bold text-slate-800">{ball.commentary}</p>
                <p className="mt-1 text-[11px] text-slate-400">{ball.batter} · bowled by {ball.bowler}</p>
                <span className="mt-2 inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-royal-700">
                  <Sparkles size={11} className="text-amber-500" /> AI commentary
                </span>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="empty-state">
          <span className="empty-icon"><Activity size={20} /></span>
          <p className="text-sm font-bold text-slate-700">Waiting for the first ball</p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-400">The live timeline reconnects automatically and replays every saved delivery.</p>
        </div>
      )}
      {!connected && balls.length > 0 ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-blue-50 px-3 py-2.5 text-[11px] text-blue-800">
          <CircleDot size={14} /> Saved match events are available while reconnecting.
        </div>
      ) : null}
    </section>
  );
}
