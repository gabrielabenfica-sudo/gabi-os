"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarCheck, ChevronLeft, ChevronRight, ClipboardList, Copy, FileDown, MoreHorizontal, Plus, Repeat, Tags, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, Input } from "@/components/ui/form-controls";
import { Segmented } from "@/components/ui/misc";
import { useConfirm } from "@/components/ui/confirm";
import { addDaysYmd, addMonthsYm, formatYm, formatYmdBR, startOfWeekYmd, weekdayOfYmd } from "@/lib/dates";
import { isVisible, longDate } from "@/lib/routine";
import type { DayContextEntry, DayPlanView, MonthDay, RoutineIndicators, RoutinePanel } from "@/server/routine";
import { ActivityDialog, type ActivityDialogMode } from "./activity-dialog";
import { PlanDialog, ReviewDialog } from "./plan-dialogs";
import { CategoriesDialog, RecurrencesDialog } from "./manage-dialogs";
import { TodayView } from "./today-view";
import { WeekView } from "./week-view";
import { MonthView } from "./month-view";
import { IndicatorsView } from "./indicators-view";
import { useRun, WeekdayPicker, type RoutineItemView, type Support } from "./shared";
import { clearRoutineDayAction, copyRoutineDayAction, deleteRoutineItemAction, duplicateRoutineItemAction, saveDayAsRecurrenceAction } from "./actions";

export type Tab = "hoje" | "semana" | "mes" | "habitos" | "indicadores";
const TAB_OPTIONS: { value: Tab; label: string }[] = [
  { value: "hoje", label: "Hoje" },
  { value: "semana", label: "Semana" },
  { value: "mes", label: "Mês" },
  { value: "habitos", label: "Hábitos" },
  { value: "indicadores", label: "Indicadores" },
];

export function RoutineClient({
  tab, today, date, month, greeting, firstName, panel, plan, dayItems, support, context, weekItems, monthDays, indicators, habits,
}: {
  tab: Tab;
  today: string;
  date: string;
  month: string;
  greeting: string;
  firstName: string;
  panel: RoutinePanel;
  plan: DayPlanView | null;
  dayItems: RoutineItemView[];
  support: Support;
  context: DayContextEntry[] | null;
  weekItems: RoutineItemView[] | null;
  monthDays: MonthDay[] | null;
  indicators: RoutineIndicators | null;
  habits: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const run = useRun();
  const confirm = useConfirm();
  const [activity, setActivity] = React.useState<ActivityDialogMode | null>(null);
  const [dialog, setDialog] = React.useState<"plan" | "review" | "recurrences" | "categories" | "copy" | "repeat" | null>(null);

  const go = (next: { aba?: Tab; dia?: string; mes?: string }) => {
    const p = new URLSearchParams();
    const aba = next.aba ?? tab;
    const dia = next.dia ?? date;
    if (aba !== "hoje") p.set("aba", aba);
    if (dia !== today) p.set("dia", dia);
    const mes = next.mes ?? (next.dia ? undefined : month);
    if (aba === "mes" && mes && mes !== dia.slice(0, 7)) p.set("mes", mes);
    const qs = p.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const openDay = (d: string) => go({ aba: "hoje", dia: d });

  const dayVisible = dayItems.filter(isVisible);
  const weekStart = startOfWeekYmd(date);
  const relative = date === today ? "Hoje" : date === addDaysYmd(today, 1) ? "Amanhã" : date === addDaysYmd(today, -1) ? "Ontem" : null;

  const remove = async (i: RoutineItemView) => {
    const ok = await confirm({
      title: `Excluir “${i.title}”?`,
      description: i.recurrenceId ? "Remove só a ocorrência deste dia. A recorrência continua nos outros dias." : "Essa ação não pode ser desfeita.",
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!ok) return false;
    return (await run(deleteRoutineItemAction(i.id))).ok;
  };

  const actions = {
    onNew: (d: string) => setActivity({ kind: "new", date: d }),
    onEdit: (i: RoutineItemView) => setActivity({ kind: "edit", item: i }),
    onDuplicate: (i: RoutineItemView) => void run(duplicateRoutineItemAction(i.id)),
    onDelete: (i: RoutineItemView) => void remove(i),
    onCopyDay: () => setDialog("copy"),
  };

  return (
    <div className="grid gap-4">
      {/* Painel do dia (sempre sobre hoje) */}
      <Card className="bg-gradient-to-br from-brand-soft/35 to-transparent p-5" data-testid="routine-panel">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{greeting}{firstName ? `, ${firstName}` : ""}!</h1>
            <p className="text-sm text-muted-foreground first-letter:uppercase">{longDate(today)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => actions.onNew(tab === "hoje" ? date : today)}><Plus /> Nova atividade</Button>
            <Button size="sm" variant="outline" onClick={() => setDialog("plan")}><ClipboardList /> Planejar meu dia</Button>
            <Button size="sm" variant="outline" onClick={() => setDialog("review")}><CalendarCheck /> Revisar o dia</Button>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div data-testid="panel-progress">
            <div className="text-xs text-muted-foreground">Progresso de hoje</div>
            <div className="text-2xl font-semibold tabular">{panel.today.total ? `${panel.today.percent}%` : "—"}</div>
            <div
              className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="Progresso de hoje"
              aria-valuenow={panel.today.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full bg-primary transition-[width]" style={{ width: `${panel.today.percent}%` }} />
            </div>
          </div>
          <div data-testid="panel-counts">
            <div className="text-xs text-muted-foreground">Concluídas / pendentes</div>
            <div className="text-2xl font-semibold tabular">
              {panel.today.done} <span className="text-base text-muted-foreground">/ {panel.today.pending}</span>
            </div>
            {panel.today.skipped > 0 && <div className="text-[11px] text-muted-foreground">{panel.today.skipped} ignorada(s)</div>}
          </div>
          <div data-testid="panel-next">
            <div className="text-xs text-muted-foreground">Próxima atividade</div>
            {panel.next ? (
              <div className="mt-1 text-sm font-medium"><span className="tabular">{panel.next.startTime}</span> · {panel.next.title}</div>
            ) : (
              <div className="mt-1 text-sm text-muted-foreground">Nada mais com horário hoje.</div>
            )}
          </div>
          <div data-testid="panel-week">
            <div className="text-xs text-muted-foreground">Consistência da semana</div>
            <div className="text-2xl font-semibold tabular">{panel.week.percent == null ? "—" : `${panel.week.percent}%`}</div>
            <div className="text-[11px] text-muted-foreground">{panel.week.daysAccomplished} de {panel.week.daysWithRoutine} dia(s) com 80%+ cumprido</div>
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Segmented ariaLabel="Visualização da rotina" value={tab} options={TAB_OPTIONS} onChange={(v) => go({ aba: v })} />
        <div className="ml-auto flex flex-wrap gap-1">
          <Button variant="ghost" size="sm" onClick={() => setDialog("recurrences")}><Repeat /> Recorrências</Button>
          <Button variant="ghost" size="sm" onClick={() => setDialog("categories")}><Tags /> Categorias</Button>
        </div>
      </div>

      {(tab === "hoje" || tab === "semana") && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label={tab === "semana" ? "Semana anterior" : "Dia anterior"} onClick={() => go({ dia: addDaysYmd(date, tab === "semana" ? -7 : -1) })}><ChevronLeft /></Button>
          <Input type="date" aria-label="Dia da rotina" value={date} onChange={(e) => e.target.value && go({ dia: e.target.value })} className="w-40" />
          <Button variant="outline" size="icon" aria-label={tab === "semana" ? "Próxima semana" : "Próximo dia"} onClick={() => go({ dia: addDaysYmd(date, tab === "semana" ? 7 : 1) })}><ChevronRight /></Button>
          {date !== today && <Button variant="ghost" size="sm" onClick={() => go({ dia: today })}>Hoje</Button>}
          {tab === "semana" && <span className="text-sm text-muted-foreground">Semana de {formatYmdBR(weekStart)} a {formatYmdBR(addDaysYmd(weekStart, 6))} · arraste para mudar o dia</span>}
          {tab === "hoje" && (
            <div className="ml-auto flex gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href={`/imprimir/rotina?dia=${date}`} target="_blank" rel="noreferrer" data-testid="routine-pdf"><FileDown /> Imprimir / PDF</a>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" className="size-8" aria-label="Mais ações da rotina"><MoreHorizontal /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setDialog("copy")}><Copy /> Copiar de outro dia</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setDialog("repeat")} disabled={!dayVisible.some((i) => !i.recurrenceId)}><Repeat /> Repetir este dia nas próximas semanas</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={!dayVisible.length}
                    className="text-danger"
                    onSelect={async () => {
                      const ok = await confirm({
                        title: "Apagar a rotina deste dia?",
                        description: "As atividades avulsas são excluídas e as recorrentes saem só deste dia.",
                        danger: true,
                        confirmLabel: "Apagar",
                      });
                      if (ok) await run(clearRoutineDayAction(date));
                    }}
                  >
                    <Trash2 /> Apagar rotina do dia
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      )}
      {tab === "mes" && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => go({ mes: addMonthsYm(month, -1) })}><ChevronLeft /></Button>
          <h2 className="min-w-40 text-center font-semibold first-letter:uppercase" data-testid="routine-month">{formatYm(month)}</h2>
          <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => go({ mes: addMonthsYm(month, 1) })}><ChevronRight /></Button>
          {month !== today.slice(0, 7) && <Button variant="ghost" size="sm" onClick={() => go({ dia: today, mes: today.slice(0, 7) })}>Mês atual</Button>}
        </div>
      )}

      {tab === "hoje" && context && (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold first-letter:uppercase" data-testid="routine-date">
            {relative && <span className="text-primary">{relative} · </span>}
            {longDate(date)}
          </h2>
          <TodayView date={date} items={dayItems} plan={plan} context={context} actions={actions} />
        </section>
      )}
      {tab === "semana" && weekItems && (
        <WeekView weekStart={weekStart} today={today} items={weekItems} onNew={actions.onNew} onEdit={actions.onEdit} onOpenDay={openDay} />
      )}
      {tab === "mes" && monthDays && <MonthView today={today} days={monthDays} onOpenDay={openDay} />}
      {tab === "habitos" && habits}
      {tab === "indicadores" && indicators && <IndicatorsView data={indicators} />}

      {activity && (
        <ActivityDialog
          key={activity.kind === "edit" ? activity.item.id : activity.kind}
          mode={activity}
          support={support}
          onClose={() => setActivity(null)}
          onDelete={
            activity.kind === "edit"
              ? async () => {
                  if (await remove(activity.item)) setActivity(null);
                }
              : undefined
          }
        />
      )}
      {dialog === "plan" && <PlanDialog date={date} plan={plan} items={dayItems} onClose={() => setDialog(null)} />}
      {dialog === "review" && <ReviewDialog date={date} plan={plan} items={dayItems} onClose={() => setDialog(null)} />}
      {dialog === "recurrences" && <RecurrencesDialog support={support} today={today} onClose={() => setDialog(null)} />}
      {dialog === "categories" && <CategoriesDialog categories={support.categories} onClose={() => setDialog(null)} />}
      {dialog === "copy" && <CopyDialog date={date} onClose={() => setDialog(null)} onSubmit={async (from) => (await run(copyRoutineDayAction(from, date))).ok} />}
      {dialog === "repeat" && <RepeatDayDialog weekday={weekdayOfYmd(date)} onClose={() => setDialog(null)} onSubmit={async (days) => (await run(saveDayAsRecurrenceAction(date, days))).ok} />}
    </div>
  );
}

function CopyDialog({ date, onClose, onSubmit }: { date: string; onClose: () => void; onSubmit: (from: string) => Promise<boolean> }) {
  const [from, setFrom] = React.useState(addDaysYmd(date, -1));
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Copiar de outro dia</DialogTitle>
          <DialogDescription>As atividades entram neste dia como pendentes. O que já existir não é duplicado.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const ok = await onSubmit(from);
            setBusy(false);
            if (ok) onClose();
          }}
        >
          <Field label="Copiar do dia" htmlFor="cp-from"><Input id="cp-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} required /></Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={busy || !from}><Copy /> Copiar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RepeatDayDialog({ weekday, onClose, onSubmit }: { weekday: number; onClose: () => void; onSubmit: (days: number[]) => Promise<boolean> }) {
  const [days, setDays] = React.useState<number[]>([weekday]);
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Repetir este dia</DialogTitle>
          <DialogDescription>As atividades avulsas deste dia viram recorrências nos dias da semana escolhidos, a partir deste dia.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const ok = await onSubmit(days);
            setBusy(false);
            if (ok) onClose();
          }}
        >
          <WeekdayPicker value={days} onChange={setDays} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={busy || !days.length}><Repeat /> Repetir</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
