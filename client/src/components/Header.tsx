import { Bell, CircleDot, Wifi, WifiOff } from "lucide-react";
import type { User } from "../types";

interface HeaderProps {
  connected: boolean;
  serverOnline: boolean;
  user: User | null;
  notificationEnabled: boolean;
  onNotifications: () => void;
  onAuth: () => void;
  onLogout: () => void;
}

export function Header({
  connected, serverOnline, user, notificationEnabled, onNotifications, onAuth, onLogout,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-royal-950/95 text-white backdrop-blur-xl">
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between px-4 sm:px-6">
        <a className="flex items-center gap-2.5" href="#" aria-label="CricPulse Live home">
          <span className="grid size-10 place-items-center rounded-xl bg-amber-400 text-royal-950 shadow-lg shadow-amber-500/20">
            <CircleDot size={22} strokeWidth={2.6} />
          </span>
          <span className="leading-tight">
            <span className="block text-[15px] font-black tracking-tight">CricPulse</span>
            <span className="text-[10px] font-bold uppercase tracking-[0.23em] text-amber-300">Live cricket</span>
          </span>
        </a>

        <div className="flex items-center gap-2 sm:gap-3">
          <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 sm:flex">
            {connected ? <Wifi size={13} className="text-emerald-400" /> : <WifiOff size={13} className="text-amber-400" />}
            {connected ? "LIVE FEED" : serverOnline ? "RECONNECTING" : "OFFLINE"}
          </span>
          <button
            type="button"
            className={`grid size-9 place-items-center rounded-xl border transition ${notificationEnabled ? "border-amber-300/50 bg-amber-300/15 text-amber-300" : "border-white/10 text-slate-300 hover:bg-white/10"}`}
            onClick={onNotifications}
            aria-label={notificationEnabled ? "Wicket alerts enabled" : "Enable wicket alerts"}
            title="Wicket alerts"
          >
            <Bell size={17} />
          </button>
          {user ? (
            <button type="button" className="flex items-center gap-2 rounded-full bg-white/10 py-1 pl-1 pr-3 text-xs font-bold hover:bg-white/15" onClick={onLogout} title="Sign out">
              <span className="grid size-7 place-items-center rounded-full bg-amber-400 text-[11px] text-royal-950">
                {user.username.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden max-w-24 truncate sm:inline">{user.username}</span>
            </button>
          ) : (
            <button type="button" className="rounded-full bg-amber-400 px-4 py-2 text-xs font-extrabold text-royal-950 transition hover:bg-amber-300" onClick={onAuth}>
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
