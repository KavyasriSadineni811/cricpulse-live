import { Bot, MessageCircle, Radio, Trophy } from "lucide-react";

export type TabId = "live" | "predictions" | "chat" | "ask";

const tabs: { id: TabId; label: string; short: string; icon: typeof Radio }[] = [
  { id: "live", label: "Live ball feed", short: "Live", icon: Radio },
  { id: "predictions", label: "Over picks", short: "Picks", icon: Trophy },
  { id: "chat", label: "Fan chat", short: "Chat", icon: MessageCircle },
  { id: "ask", label: "Ask the match", short: "Ask AI", icon: Bot },
];

export function MatchTabs({ active, onChange }: { active: TabId; onChange: (tab: TabId) => void }) {
  return (
    <nav aria-label="Match features" className="sticky top-[68px] z-20 -mx-4 mt-6 border-b border-slate-200 bg-slate-50/95 px-4 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:bg-white sm:px-2">
      <div className="flex justify-between gap-1 sm:justify-start">
        {tabs.map(({ id, label, short, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            aria-current={active === id ? "page" : undefined}
            className={`tab-button group flex min-w-0 flex-1 items-center justify-center gap-2 border-b-2 px-2 py-3 text-[11px] font-extrabold transition sm:flex-none sm:px-5 sm:py-3.5 sm:text-xs ${active === id ? "border-amber-500 text-royal-800" : "border-transparent text-slate-400 hover:text-slate-700"}`}
          >
            <Icon size={16} className={active === id ? "text-amber-500" : "group-hover:text-royal-700"} />
            <span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
