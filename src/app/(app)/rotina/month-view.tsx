import { cn } from "@/lib/utils";
import { WEEKDAY_SHORT } from "@/lib/routine";
import type { MonthDay } from "@/server/routine";

/** Calendário do mês: progresso da rotina em cada dia + compromissos da Agenda. Clicar abre o dia. */
export function MonthView({ today, days, onOpenDay }: { today: string; days: MonthDay[]; onOpenDay: (date: string) => void }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card" data-testid="month-view">
      <div className="grid grid-cols-7 bg-muted/60 text-xs text-muted-foreground">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => <div key={d} className="px-2 py-1.5">{WEEKDAY_SHORT[d]}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const s = d.summary;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => onOpenDay(d.date)}
              aria-label={`Abrir ${d.date.split("-").reverse().join("/")}`}
              data-month-day={d.date}
              className={cn("min-h-24 border-l border-t border-border p-1 text-left align-top hover:bg-accent/40", !d.inMonth && "bg-muted/30 text-muted-foreground")}
            >
              <div className={cn("flex size-6 items-center justify-center rounded-full text-xs", d.date === today && "bg-primary text-primary-foreground")}>{Number(d.date.slice(8))}</div>
              {s.total > 0 && (
                <div className="mt-0.5">
                  <div className="text-[11px] tabular" data-testid="month-day-summary">{s.done}/{s.total} feitas · {s.percent}%</div>
                  <div className="h-1 overflow-hidden rounded-full bg-muted">
                    <div className={cn("h-full", s.percent === 100 ? "bg-success" : "bg-primary")} style={{ width: `${s.percent}%` }} />
                  </div>
                </div>
              )}
              {d.projected > 0 && <div className="mt-0.5 text-[11px] text-muted-foreground">{d.projected === 1 ? "1 recorrente prevista" : `${d.projected} recorrentes previstas`}</div>}
              {d.events.slice(0, 2).map((e) => (
                <div key={e.key} className="mt-0.5 truncate rounded px-1 text-[10px]" style={{ background: `${e.color}22`, color: e.color }}>
                  {e.time && `${e.time} `}
                  {e.title}
                </div>
              ))}
              {d.events.length > 2 && <div className="text-[10px] text-muted-foreground">+{d.events.length - 2} compromisso(s)</div>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
