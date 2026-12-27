import type { ReactNode } from "react";
import { ArrowUpRight, CircleDot, Target, Timer } from "lucide-react";
import type { Match } from "../types";

const oversLabel = (legalBalls: number) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

interface ScoreboardProps {
  match: Match;
  summary: string[];
  onRefresh: () => void;
}

export function Scoreboard({ match, summary, onRefresh }: ScoreboardProps) {
  const runRate = match.legalBalls ? (match.score / (match.legalBalls / 6)).toFixed(2) : "0.00";
  const battingCode = match.innings === 1 ? match.homeCode : match.awayCode;
  return (
    <section aria-label="Live scoreboard" className="overflow-hidden rounded-[26px] bg-gradient-to-br from-royal-800 via-royal-900 to-[#101a3c] text-white shadow-xl shadow-royal-950/15">
      <div className="scoreboard-glow relative px-5 pb-5 pt-5 sm:px-8 sm:pb-7 sm:pt-7">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-blue-200/75">
              <span className="live-dot" /> IPL · Match 29 · Wankhede Stadium
            </div>
            <h1 className="mt-2 text-xl font-black tracking-tight sm:text-2xl">MI <span className="text-amber-300">vs</span> CSK</h1>
          </div>
          <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-amber-200">
            Innings {match.innings} · {battingCode} batting
          </span>
        </div>

        <div className="relative z-10 mt-7 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:mt-8 sm:gap-8">
          <TeamMark code={match.homeCode} name={match.homeTeam} active={match.innings === 1} />
          <div className="min-w-0 text-center">
            <div className="font-score text-[56px] font-black leading-none tracking-[-0.06em] sm:text-[76px]">
              {match.score}<span className="text-amber-300">/{match.wickets}</span>
            </div>
            <div className="mt-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-100/70 sm:text-sm">
              <Timer size={14} /> {oversLabel(match.legalBalls)} <span className="text-blue-100/40">overs</span>
            </div>
          </div>
          <TeamMark code={match.awayCode} name={match.awayTeam} active={match.innings === 2} />
        </div>

        <div className="relative z-10 mt-6 grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-white/[0.055] py-3.5">
          <Stat label="Run rate" value={runRate} icon={<ArrowUpRight size={14} />} />
          <Stat label="Target" value={match.target === null ? "—" : String(match.target)} icon={<Target size={14} />} />
          <Stat label="Status" value={match.status === "completed" ? match.winner ?? "Tie" : "In play"} icon={<CircleDot size={13} />} />
        </div>
        <button type="button" className="absolute right-4 top-[72px] z-20 hidden text-[10px] font-bold text-blue-100/50 hover:text-white sm:block" onClick={onRefresh}>
          Refresh score
        </button>
      </div>

      <div className="border-t border-white/10 bg-white/[0.035] px-5 py-4 sm:px-8">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-amber-300/15 text-amber-300">
            <span className="text-sm">✦</span>
          </span>
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-amber-200">
              AI innings pulse <span className="rounded bg-white/10 px-1.5 py-0.5 text-[8px] tracking-wide text-blue-100/60">3 POINTS</span>
            </div>
            <ul className="grid gap-1.5 sm:grid-cols-3 sm:gap-4">
              {summary.slice(0, 3).map((item, index) => (
                <li key={`${index}-${item}`} className="flex gap-2 text-xs leading-relaxed text-blue-50/75">
                  <span className="mt-[1px] font-black text-amber-300">0{index + 1}</span><span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function TeamMark({ code, name, active }: { code: string; name: string; active: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col items-center gap-2 text-center ${active ? "" : "opacity-55"}`}>
      <span className={`grid size-12 place-items-center rounded-2xl border text-sm font-black sm:size-14 sm:text-base ${code === "MI" ? "border-blue-300/30 bg-blue-400/20 text-blue-100" : "border-amber-300/35 bg-amber-300/15 text-amber-200"}`}>
        {code}
      </span>
      <span className="max-w-20 truncate text-[10px] font-bold text-blue-100/75 sm:max-w-none sm:text-xs">{name}</span>
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.14em] text-blue-100/50 sm:text-[10px]">{icon}{label}</span>
      <span className="max-w-full truncate text-sm font-extrabold text-white sm:text-base">{value}</span>
    </div>
  );
}
