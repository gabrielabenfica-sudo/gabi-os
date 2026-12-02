"use client";

import * as React from "react";
import { DndContext, KeyboardSensor, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { Plus, Repeat } from "lucide-react";
import { Checkbox } from "@/components/ui/misc";
import { addDaysYmd, weekdayOfYmd } from "@/lib/dates";
import { daySummary, isVisible, shortDate, sortDay, WEEKDAY_SHORT } from "@/lib/routine";
import { cn } from "@/lib/utils";
import { useRun, type RoutineItemView } from "./shared";
import { moveRoutineItemAction, setRoutineStatusAction } from "./actions";

/** Semana de segunda a domingo; arraste uma atividade para outro dia para reorganizar. */
export function WeekView({
  weekStart, today, items, onNew, onEdit, onOpenDay,
}: {
  weekStart: string;
  today: string;
  items: RoutineItemView[];
  onNew: (date: string) => void;
  onEdit: (item: RoutineItemView) => void;
  onOpenDay: (date: string) => void;
}) {
  const run = useRun();
  const days = Array.from({ length: 7 }, (_, k) => addDaysYmd(weekStart, k));
  // Dia mostrado enquanto o servidor confirma a mudança (arrastar)
  const [moved, setMoved] = React.useState<Record<string, string>>({});
  const [done, setDone] = React.useState<Record<string, boolean>>({});
  React.useEffect(() => {
    setMoved({});
    setDone({});
  }, [items]);
  const dayOf = (i: RoutineItemView) => moved[i.id] ?? i.date;
  const view = items.map((i) => (i.id in done ? { ...i, status: done[i.id] ? ("DONE" as const) : ("PENDING" as const) } : i));
  const byDay = Object.fromEntries(days.map((d) => [d, sortDay(view.filter((i) => dayOf(i) === d && isVisible(i)))]));
  const lastDrag = React.useRef(0);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    lastDrag.current = Date.now();
    if (!over) return;
    const id = String(active.id), to = String(over.id);
    const item = items.find((i) => i.id === id);
    if (!item || dayOf(item) === to) return;
    setMoved((m) => ({ ...m, [id]: to }));
    const r = await run(moveRoutineItemAction(id, { date: to }));
    if (!r.ok) setMoved((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragEnd={onDragEnd}
      accessibility={{ screenReaderInstructions: { draggable: "Pressione espaço para pegar a atividade, use as setas para mover e espaço novamente para soltar." } }}
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-7" data-testid="week-view">
        {days.map((d) => (
          <DayColumn
            key={d}
            date={d}
            today={today}
            items={byDay[d]!}
            onNew={() => onNew(d)}
            onOpenDay={() => onOpenDay(d)}
            onEdit={(i) => Date.now() - lastDrag.current > 300 && onEdit(i)}
            onToggle={async (i, v) => {
              setDone((m) => ({ ...m, [i.id]: v }));
              const r = await run(setRoutineStatusAction(i.id, v ? "DONE" : "PENDING"));
              if (!r.ok) setDone((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== i.id)));
            }}
          />
        ))}
      </div>
    </DndContext>
  );
}

function DayColumn({
  date, today, items, onNew, onOpenDay, onEdit, onToggle,
}: {
  date: string;
  today: string;
  items: RoutineItemView[];
  onNew: () => void;
  onOpenDay: () => void;
  onEdit: (i: RoutineItemView) => void;
  onToggle: (i: RoutineItemView, done: boolean) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: date });
  const s = daySummary(items);
  const label = `${WEEKDAY_SHORT[weekdayOfYmd(date)]} ${shortDate(date)}`;
  return (
    <section
      ref={setNodeRef}
      aria-label={label}
      data-day={date}
      className={cn("flex min-h-44 flex-col rounded-xl border border-border bg-card p-2", date === today && "ring-2 ring-primary", isOver && "bg-accent/50")}
    >
      <div className="flex items-center justify-between px-1">
        <button type="button" className="text-left" onClick={onOpenDay} aria-label={`Abrir ${label}`}>
          <div className="text-xs text-muted-foreground">{WEEKDAY_SHORT[weekdayOfYmd(date)]}</div>
          <div className="text-sm font-semibold">{shortDate(date)}</div>
        </button>
        <div className="flex items-center gap-1">
          {s.total > 0 && <span className="text-[11px] tabular text-muted-foreground" data-testid="week-day-count">{s.done}/{s.total}</span>}
          <button type="button" className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Nova atividade em ${shortDate(date)}`} onClick={onNew}>
            <Plus className="size-4" />
          </button>
        </div>
      </div>
      {s.total > 0 && (
        <div className="my-1 h-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary" style={{ width: `${s.percent}%` }} />
        </div>
      )}
      <div className="flex min-h-10 flex-1 flex-col gap-1">
        {items.map((i) => <Card key={i.id} item={i} date={date} onEdit={() => onEdit(i)} onToggle={(v) => onToggle(i, v)} />)}
      </div>
    </section>
  );
}

function Card({ item: i, date, onEdit, onToggle }: { item: RoutineItemView; date: string; onEdit: () => void; onToggle: (done: boolean) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: i.id });
  const done = i.status === "DONE";
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), borderLeftColor: i.category?.color }}
      {...attributes}
      {...listeners}
      role="button"
      aria-label={`${i.title} em ${shortDate(date)}`}
      data-week-item={i.title}
      onClick={onEdit}
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e);
        if (e.key === "Enter") onEdit();
      }}
      className={cn(
        "cursor-pointer touch-none rounded-md border border-l-[3px] border-border bg-background px-2 py-1 text-xs",
        done && "opacity-60",
        i.status === "SKIPPED" && "opacity-50",
        isDragging && "relative z-20 shadow-lg",
      )}
    >
      <div className="flex items-center gap-1">
        <Checkbox
          className="size-3"
          checked={done}
          aria-label={`Concluir ${i.title} em ${shortDate(date)}`}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => onToggle(e.target.checked)}
        />
        {i.startTime && <span className="tabular text-muted-foreground">{i.startTime}</span>}
        {i.recurrenceId && <Repeat className="size-2.5 text-muted-foreground" aria-label="Recorrente" />}
      </div>
      <div className={cn("truncate font-medium", done && "line-through")}>{i.title}</div>
    </div>
  );
}
