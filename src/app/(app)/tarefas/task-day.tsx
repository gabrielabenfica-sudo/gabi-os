"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, ListChecks, MapPin, Plus, Repeat } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, WsDot } from "@/components/ui/misc";
import { PriorityBadge } from "@/components/priority";
import { addDaysYmd, formatLongDateBR, formatYmdBR, weekdayOfYmd, ymdToDate } from "@/lib/dates";
import { isRecurringTask, REPEAT_SHORT } from "@/lib/task-days";
import { cn } from "@/lib/utils";
import type { DayAgendaEvent, DayTask, TaskDayData } from "@/server/tasks-day";
import type { TaskMeta } from "./types";
import { setTaskDoneOnDayAction } from "./actions";

const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAY_LONG = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** Lista simples, dia por dia: tarefas únicas e as que se repetem, mais a Google Agenda do dia. */
export function TaskDay({
  data,
  meta,
  showWorkspace,
  onSelectDay,
  onOpen,
  onCreate,
}: {
  data: TaskDayData;
  meta: TaskMeta;
  showWorkspace: boolean;
  onSelectDay: (day: string | null) => void;
  onOpen: (taskId: string) => void;
  onCreate: (dueDate: string) => void;
}) {
  const { day, week, weekCounts, tasks, undated, agenda } = data;
  const go = (d: string) => onSelectDay(d === meta.today ? null : d);
  const doneCount = tasks.filter((t) => t.doneOnDay).length;

  return (
    <div className="grid gap-4">
      <Card className="grid gap-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label="Dia anterior" onClick={() => go(addDaysYmd(day, -1))}>
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="sm" className="h-9" onClick={() => go(meta.today)} disabled={day === meta.today}>
              Hoje
            </Button>
            <Button variant="outline" size="icon" aria-label="Próximo dia" onClick={() => go(addDaysYmd(day, 1))}>
              <ChevronRight />
            </Button>
            <h2 className="ml-2 text-sm font-semibold first-letter:uppercase" data-testid="dia-titulo">
              {formatLongDateBR(ymdToDate(day), "UTC")}
            </h2>
          </div>
          <span className="text-xs text-muted-foreground" data-testid="dia-progresso">
            {tasks.length ? `${doneCount} de ${tasks.length} feitas` : "Nenhuma tarefa"}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1" role="group" aria-label="Dias da semana">
          {week.map((d) => {
            const wd = weekdayOfYmd(d);
            const count = weekCounts[d] ?? 0;
            return (
              <button
                key={d}
                type="button"
                onClick={() => go(d)}
                aria-pressed={d === day}
                aria-label={`${WEEKDAY_LONG[wd]}, ${formatYmdBR(d)}${count ? ` (${count} ${count === 1 ? "tarefa" : "tarefas"})` : ""}`}
                data-day={d}
                data-has-tasks={count > 0 ? "true" : "false"}
                className={cn(
                  "rounded-lg border py-1.5 text-center transition-colors",
                  d === day ? "border-primary bg-brand-soft/40" : "border-border hover:bg-accent",
                )}
              >
                <div className="text-[11px] text-muted-foreground">{WEEKDAY_SHORT[wd]}</div>
                <div className={cn("text-sm font-medium tabular", d === meta.today && "text-primary")}>{Number(d.slice(8))}</div>
                <div className={cn("mx-auto mt-0.5 size-1 rounded-full", count > 0 ? "bg-primary/70" : "bg-transparent")} aria-hidden />
              </button>
            );
          })}
        </div>

        {tasks.length ? (
          <ul className="grid gap-2" aria-label="Tarefas do dia">
            {tasks.map((t) => (
              <DayTaskRow key={t.id} task={t} day={day} showWorkspace={showWorkspace} onOpen={() => onOpen(t.id)} />
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={ListChecks}
            title="Nenhuma tarefa neste dia"
            description="Crie uma tarefa única para este dia ou uma que se repete."
            action={
              <Button size="sm" variant="outline" onClick={() => onCreate(day)}>
                <Plus /> Adicionar tarefa
              </Button>
            }
          />
        )}
      </Card>

      {agenda && agenda.length > 0 && (
        <Card className="grid gap-2 p-4" aria-label="Da sua Google Agenda">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <CalendarDays className="size-3.5" /> Da sua Google Agenda
          </div>
          {agenda.map((e) => (
            <AgendaEventRow key={e.key} event={e} />
          ))}
        </Card>
      )}

      {undated.length > 0 && (
        <Card className="grid gap-2 p-4" aria-label="Sem dia marcado">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Sem dia marcado</h2>
            <span className="text-xs text-muted-foreground">{undated.length}</span>
          </div>
          <p className="text-xs text-muted-foreground">Toque para escolher o dia de cada uma.</p>
          {undated.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onOpen(t.id)}
              className="flex w-full items-center gap-2 rounded-lg border border-border p-2 text-left text-sm hover:border-primary/50"
            >
              {showWorkspace && <WsDot color={t.workspace.color} />}
              <span className="flex-1 truncate">{t.title}</span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </button>
          ))}
        </Card>
      )}
    </div>
  );
}

function DayTaskRow({ task, day, showWorkspace, onOpen }: { task: DayTask; day: string; showWorkspace: boolean; onOpen: () => void }) {
  const [done, setDone] = React.useState(task.doneOnDay);
  const [pending, startTransition] = React.useTransition();
  React.useEffect(() => setDone(task.doneOnDay), [task.doneOnDay]);
  const recurring = isRecurringTask(task);

  const toggle = () => {
    const value = !done;
    setDone(value);
    startTransition(async () => {
      const r = await setTaskDoneOnDayAction(task.id, day, value);
      if (!r.ok) {
        setDone(!value);
        toast.error(r.error);
      } else toast.success(r.message);
    });
  };

  return (
    <li
      className={cn("flex items-start gap-3 rounded-xl border border-border bg-card p-3", done && "bg-muted/40")}
      data-day-task={task.title}
      data-done={done ? "true" : "false"}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        onClick={toggle}
        disabled={pending}
        aria-label={done ? `Desmarcar ${task.title}` : `Marcar ${task.title} como feita`}
        className={cn(
          "mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
          done ? "border-primary bg-primary text-primary-foreground" : "border-input hover:border-primary",
        )}
      >
        {done && (
          <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
            <path d="M2.5 6.5l2.5 2.5 4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <div className={cn("text-sm font-medium", done && "text-muted-foreground line-through")}>{task.title}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <PriorityBadge priority={task.priority} />
          {showWorkspace && (
            <span className="inline-flex items-center gap-1">
              <WsDot color={task.workspace.color} className="size-2" /> {task.workspace.name}
            </span>
          )}
          {recurring && (
            <span className="inline-flex items-center gap-1">
              <Repeat className="size-3" /> {REPEAT_SHORT[task.repeat]}
            </span>
          )}
          {!recurring && !task.status.isDone && task.status.category !== "TODO" && <span>{task.status.name}</span>}
          {task.project && <span className="truncate">{task.project.name}</span>}
          {task.agendaEventId && (
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="size-3" /> Na agenda
            </span>
          )}
        </div>
      </button>
    </li>
  );
}

function AgendaEventRow({ event }: { event: DayAgendaEvent }) {
  return (
    <div className="rounded-lg border border-border bg-card p-2" style={{ borderLeft: `3px solid ${event.color}` }} data-agenda-event={event.title}>
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <CalendarDays className="size-3 shrink-0" style={{ color: event.color }} />
        <span className="tabular">{event.allDay ? "Dia todo" : `${event.startTime}–${event.endTime}`}</span>
        {event.calendarName && <span className="truncate">· {event.calendarName}</span>}
      </div>
      <div className="text-sm font-medium">{event.title}</div>
      {event.location && (
        <div className="mt-1 inline-flex items-center gap-1 truncate text-xs text-muted-foreground">
          <MapPin className="size-3" /> {event.location}
        </div>
      )}
      <Link href={`/agenda?e=${event.eventId}`} className="mt-1 block text-[11px] text-primary hover:underline">
        Ver na Agenda
      </Link>
    </div>
  );
}
