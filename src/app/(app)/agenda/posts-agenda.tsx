"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { addDaysYmd, addMonthsYm, eachDayYmd, endOfMonthYmd, formatYm, startOfWeekYmd } from "@/lib/dates";
import { SCRIPT_STATUS_COLOR } from "@/lib/scripts";
import { cn } from "@/lib/utils";
import type { ScriptView } from "@/server/scripts";
import { ScriptDialog, type ScriptWs } from "../roteiros/script-dialog";
import { StatusPill } from "../roteiros/scripts-client";

const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const LONG = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const longDate = (ymd: string) => LONG.format(new Date(`${ymd}T12:00:00Z`));

/** Agenda de postagens: os roteiros no dia em que cada vídeo vai ao ar. */
export function PostsAgenda({
  month,
  today,
  scripts,
  undated,
  workspaces,
  defaultWorkspaceId,
  tabs,
}: {
  month: string;
  today: string;
  scripts: ScriptView[];
  undated: ScriptView[];
  workspaces: ScriptWs[];
  defaultWorkspaceId: string;
  tabs: React.ReactNode;
}) {
  const [selected, setSelected] = React.useState(today.slice(0, 7) === month ? today : `${month}-01`);
  const [editing, setEditing] = React.useState<{ script: ScriptView | null; date?: string } | null>(null);
  React.useEffect(() => setSelected(today.slice(0, 7) === month ? today : `${month}-01`), [month, today]);

  const gridStart = startOfWeekYmd(`${month}-01`);
  const gridEnd = addDaysYmd(startOfWeekYmd(endOfMonthYmd(`${month}-01`)), 6);
  const days = eachDayYmd(gridStart, gridEnd);
  const byDay = React.useMemo(() => {
    const m = new Map<string, ScriptView[]>();
    for (const s of scripts) if (s.postDate) m.set(s.postDate, [...(m.get(s.postDate) ?? []), s]);
    return m;
  }, [scripts]);
  const ofDay = byDay.get(selected) ?? [];

  return (
    <div className="grid gap-4">
      <PageHeader
        title="Agenda"
        description="Na aba Postagens ficam os roteiros no dia em que cada vídeo vai ao ar."
        actions={
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" asChild>
              <Link href={`/agenda?aba=postagens&mes=${addMonthsYm(month, -1)}`} aria-label="Mês anterior"><ChevronLeft /></Link>
            </Button>
            <span className="min-w-36 text-center text-sm font-medium capitalize" data-testid="posts-month">{formatYm(month)}</span>
            <Button variant="outline" size="icon" asChild>
              <Link href={`/agenda?aba=postagens&mes=${addMonthsYm(month, 1)}`} aria-label="Próximo mês"><ChevronRight /></Link>
            </Button>
          </div>
        }
      />
      {tabs}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="overflow-hidden rounded-xl border border-border bg-card" role="grid" aria-label={`Postagens de ${formatYm(month)}`}>
          <div className="grid grid-cols-7 bg-muted/50 text-xs text-muted-foreground" role="row">
            {WEEKDAYS.map((d) => (
              <div key={d} className="px-2 py-1.5" role="columnheader">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7" role="rowgroup">
            {days.map((d) => {
              const items = byDay.get(d) ?? [];
              const outside = d.slice(0, 7) !== month;
              return (
                <button
                  key={d}
                  type="button"
                  role="gridcell"
                  data-day={d}
                  aria-selected={selected === d}
                  onClick={() => setSelected(d)}
                  onDoubleClick={() => setEditing({ script: null, date: d })}
                  className={cn(
                    "min-h-[92px] border-l border-t border-border p-1 text-left align-top hover:bg-muted/40",
                    outside && "bg-muted/20 text-muted-foreground",
                    selected === d && "ring-2 ring-inset ring-ring",
                  )}
                >
                  <div className={cn("mb-1 flex size-6 items-center justify-center rounded-full text-xs", d === today && "bg-primary text-primary-foreground")}>{Number(d.slice(8))}</div>
                  {items.slice(0, 3).map((s) => {
                    const color = SCRIPT_STATUS_COLOR[s.status];
                    return (
                      <div key={s.id} className={cn("mb-0.5 truncate rounded px-1 text-[11px]", s.status === "POSTED" && "line-through opacity-60")} style={{ background: `${color}22`, color }}>
                        {s.title}
                      </div>
                    );
                  })}
                  {items.length > 3 && <div className="text-[11px] text-muted-foreground">+{items.length - 3}</div>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid content-start gap-4">
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold first-letter:uppercase">{longDate(selected)}</h3>
              <Button variant="ghost" size="icon" onClick={() => setEditing({ script: null, date: selected })} aria-label="Novo roteiro neste dia">
                <Plus />
              </Button>
            </div>
            {!ofDay.length && <p className="text-sm text-muted-foreground">Nenhuma postagem neste dia.</p>}
            <div className="grid gap-2">
              {ofDay.map((s) => (
                <button key={s.id} type="button" className="w-full rounded-lg border border-border p-2 text-left hover:border-ring/60" onClick={() => setEditing({ script: s })}>
                  <div className="text-sm font-medium">{s.title}</div>
                  {s.hook && <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{s.hook}</div>}
                  <div className="mt-1"><StatusPill status={s.status} /></div>
                </button>
              ))}
            </div>
          </Card>

          {undated.length > 0 && (
            <Card className="grid gap-2 p-4">
              <h3 className="text-sm font-semibold">Roteiros sem dia</h3>
              <p className="text-xs text-muted-foreground">Escolha o dia para cada um aparecer na agenda.</p>
              {undated.map((s) => (
                <button key={s.id} type="button" onClick={() => setEditing({ script: s })} className="w-full truncate rounded-lg border border-border p-2 text-left text-sm hover:border-ring/60">
                  {s.title}
                </button>
              ))}
            </Card>
          )}
        </div>
      </div>

      {editing && (
        <ScriptDialog
          script={editing.script}
          defaultDate={editing.date ?? selected}
          defaultWorkspaceId={defaultWorkspaceId}
          workspaces={workspaces}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
