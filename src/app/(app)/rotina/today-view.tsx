"use client";

import * as React from "react";
import Link from "next/link";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle, ArrowRight, CalendarDays, CalendarPlus, Clapperboard, Copy, GripVertical, Link2, ListChecks, Pencil, Plus, Repeat, Sun, Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/form-controls";
import { Checkbox, EmptyState, WsDot } from "@/components/ui/misc";
import { PriorityBadge } from "@/components/priority";
import { addDaysYmd } from "@/lib/dates";
import { durationLabel, findOverlaps, freeSlots, isVisible, positionBetween, routineKey, shortDate, sortDay, STATUS_LABEL, STATUS_ORDER, type RoutineStatusKey } from "@/lib/routine";
import { cn } from "@/lib/utils";
import type { DayContextEntry, DayPlanView } from "@/server/routine";
import { CategoryChip, useRun, type RoutineItemView } from "./shared";
import { createRoutineItemAction, moveRoutineItemAction, setRoutineStatusAction, transferRoutineItemsAction } from "./actions";

export type TodayActions = {
  onNew: (date: string) => void;
  onEdit: (item: RoutineItemView) => void;
  onDuplicate: (item: RoutineItemView) => void;
  onDelete: (item: RoutineItemView) => void;
  onCopyDay: () => void;
};

/** Cronograma do dia: ordem por horário (padrão) e reorganização arrastando. */
export function TodayView({
  date, items, plan, context, actions,
}: { date: string; items: RoutineItemView[]; plan: DayPlanView | null; context: DayContextEntry[]; actions: TodayActions }) {
  const run = useRun();
  const visible = React.useMemo(() => sortDay(items.filter(isVisible)), [items]);
  const moved = items.filter((i) => i.movedTo);
  const [order, setOrder] = React.useState(() => visible.map((i) => i.id));
  React.useEffect(() => setOrder(visible.map((i) => i.id)), [visible]);
  const byId = new Map(visible.map((i) => [i.id, i]));
  const list = order.map((id) => byId.get(id)).filter((i): i is RoutineItemView => !!i);
  const [transfer, setTransfer] = React.useState<RoutineItemView | null>(null);
  // Status mostrado na hora, enquanto o servidor confirma
  const [optimistic, setOptimistic] = React.useState<Record<string, RoutineStatusKey>>({});
  React.useEffect(() => setOptimistic({}), [items]);
  const setStatus = async (id: string, s: RoutineStatusKey) => {
    setOptimistic((o) => ({ ...o, [id]: s }));
    const r = await run(setRoutineStatusAction(id, s));
    if (!r.ok) setOptimistic((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id)));
  };

  const overlaps = findOverlaps(visible.filter((i) => i.status !== "SKIPPED"));
  const dayStart = plan?.dayStart ?? "06:00", dayEnd = plan?.dayEnd ?? "22:00";
  const slots = freeSlots(visible, dayStart, dayEnd);
  const keys = new Set(visible.map(routineKey));
  const priorities = plan?.priorities.filter(Boolean) ?? [];

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = order.indexOf(String(active.id)), to = order.indexOf(String(over.id));
    const next = arrayMove(order, from, to);
    setOrder(next);
    const pos = (id: string | undefined) => (id ? byId.get(id)!.position : null);
    const r = await run(moveRoutineItemAction(String(active.id), { position: positionBetween(pos(next[to - 1]), pos(next[to + 1])) }));
    if (!r.ok) setOrder(visible.map((i) => i.id));
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="grid content-start gap-2">
        {list.length === 0 ? (
          <EmptyState
            icon={Sun}
            title="Nenhuma atividade neste dia"
            description="Crie atividades avulsas ou recorrentes, ou use “Planejar meu dia”."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" onClick={() => actions.onNew(date)}><Plus /> Nova atividade</Button>
                <Button size="sm" variant="outline" onClick={actions.onCopyDay}><Copy /> Copiar de outro dia</Button>
              </div>
            }
          />
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onDragEnd}
            accessibility={{ screenReaderInstructions: { draggable: "Pressione espaço para pegar a atividade, use as setas para mover e espaço novamente para soltar." } }}
          >
            <SortableContext items={order} strategy={verticalListSortingStrategy}>
              <ol className="grid gap-2" data-testid="routine-list">
                {list.map((i) => (
                  <Row
                    key={i.id}
                    item={optimistic[i.id] ? { ...i, status: optimistic[i.id]! } : i}
                    conflict={overlaps.has(i.id)}
                    onStatus={(s) => void setStatus(i.id, s)}
                    onEdit={() => actions.onEdit(i)}
                    onDuplicate={() => actions.onDuplicate(i)}
                    onDelete={() => actions.onDelete(i)}
                    onTransfer={() => setTransfer(i)}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
        {moved.length > 0 && (
          <p className="text-xs text-muted-foreground" data-testid="routine-moved">
            Transferidas deste dia: {moved.map((t) => `${t.title} → ${shortDate(t.movedTo!)}`).join("; ")}
          </p>
        )}
      </div>

      <aside className="grid content-start gap-3">
        <Card className="grid gap-2 p-4" data-testid="day-priorities">
          <h3 className="text-sm font-semibold">Prioridades do dia</h3>
          {priorities.length ? (
            <ol className="list-decimal space-y-0.5 pl-5 text-sm">{priorities.map((p, k) => <li key={k}>{p}</li>)}</ol>
          ) : (
            <p className="text-sm text-muted-foreground">Defina em “Planejar meu dia”.</p>
          )}
          {plan?.notes && <p className="whitespace-pre-wrap border-t border-border pt-2 text-sm text-muted-foreground">{plan.notes}</p>}
          {plan?.achievement && <p className="border-t border-border pt-2 text-sm"><span className="text-muted-foreground">Conquista: </span>{plan.achievement}</p>}
        </Card>
        <Card className="grid gap-1 p-4" data-testid="free-slots">
          <h3 className="text-sm font-semibold">
            Horários livres <span className="text-xs font-normal text-muted-foreground">({dayStart}–{dayEnd})</span>
          </h3>
          {!slots.length ? (
            <p className="text-sm text-muted-foreground">Sem janelas livres de 15 min ou mais.</p>
          ) : (
            slots.map((s) => (
              <div key={s.start} className="flex justify-between text-sm tabular">
                <span>{s.start}–{s.end}</span>
                <span className="text-xs text-muted-foreground">{durationLabel(s.start, s.end)}</span>
              </div>
            ))
          )}
        </Card>
        <Card className="grid gap-3 p-4" data-testid="routine-context">
          <div>
            <h3 className="text-sm font-semibold">Também neste dia</h3>
            <p className="text-xs text-muted-foreground">Compromissos, prazos e postagens. Use + para colocar na rotina.</p>
          </div>
          {context.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nada na agenda, nas tarefas ou nos roteiros para este dia.</p>
          ) : (
            <ul className="grid gap-1.5">
              {context.map((c) => {
                const Icon = c.kind === "event" ? CalendarDays : c.kind === "task" ? ListChecks : Clapperboard;
                const inRoutine = keys.has(routineKey(c));
                return (
                  <li key={`${c.kind}-${c.id}`} className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-accent/50" data-context={c.title}>
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    <Link href={c.href} className="grid min-w-0 flex-1 text-sm hover:underline">
                      <span className="truncate">{c.title}</span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <WsDot color={c.workspace.color} className="size-2" />
                        {c.startTime ? `${c.startTime}${c.endTime ? `–${c.endTime}` : ""}` : c.kind === "task" ? "Prazo hoje" : "Dia todo"}
                      </span>
                    </Link>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      disabled={inRoutine}
                      aria-label={inRoutine ? `${c.title} já está na rotina` : `Adicionar ${c.title} à rotina`}
                      onClick={() =>
                        void run(
                          createRoutineItemAction({
                            date, title: c.title, startTime: c.startTime, endTime: c.startTime ? c.endTime : null, workspaceId: c.workspace.id,
                            taskId: c.kind === "task" ? c.id : null,
                          }),
                        )
                      }
                    >
                      <Plus />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          <Button variant="ghost" size="sm" asChild className="justify-self-start">
            <Link href="/agenda?novo=1"><CalendarPlus /> Novo compromisso</Link>
          </Button>
        </Card>
      </aside>

      {transfer && <TransferDialog item={transfer} onClose={() => setTransfer(null)} />}
    </div>
  );
}

function Row({
  item: i, conflict, onStatus, onEdit, onDuplicate, onDelete, onTransfer,
}: {
  item: RoutineItemView;
  conflict: boolean;
  onStatus: (s: RoutineStatusKey) => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onTransfer: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: i.id });
  const dur = durationLabel(i.startTime, i.endTime);
  const done = i.status === "DONE";
  const canTransfer = i.status === "PENDING" || i.status === "IN_PROGRESS";
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, borderLeftColor: i.category?.color }}
      data-item={i.title}
      data-status={i.status}
      className={cn(
        "flex items-start gap-2 rounded-xl border border-l-4 border-border bg-card p-3",
        !i.category && "border-l-border",
        done && "opacity-75",
        i.status === "SKIPPED" && "opacity-60",
        isDragging && "relative z-10 shadow-lg",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        className="mt-0.5 cursor-grab touch-none text-muted-foreground"
        aria-label={`Arrastar ${i.title} para reorganizar`}
      >
        <GripVertical className="size-4" />
      </button>
      <Checkbox className="mt-1 size-4" checked={done} aria-label={`Concluir ${i.title}`} onChange={(e) => onStatus(e.target.checked ? "DONE" : "PENDING")} />
      <div className="w-20 shrink-0 text-sm tabular">
        {i.startTime ? (
          <>
            <div className="font-medium">{i.startTime}</div>
            {i.endTime && <div className="text-xs text-muted-foreground">até {i.endTime}</div>}
            {dur && <div className="text-[11px] text-muted-foreground">{dur}</div>}
          </>
        ) : (
          <div className="text-xs text-muted-foreground">Sem horário</div>
        )}
      </div>
      <div className="grid min-w-0 flex-1 gap-1">
        <p className={cn("font-medium leading-snug", done && "text-muted-foreground line-through")}>
          {i.title}
          {i.recurrenceId && <Repeat className="ml-1 inline size-3 text-muted-foreground" aria-label="Recorrente" />}
        </p>
        {i.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{i.notes}</p>}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <CategoryChip category={i.category} />
          <PriorityBadge priority={i.priority} />
          {i.workspace && <span className="flex items-center gap-1"><WsDot color={i.workspace.color} /> {i.workspace.name}</span>}
          {i.isExtra && <Badge variant="brand">Extra</Badge>}
          {(i.task || i.project) && (
            <span className="inline-flex items-center gap-1">
              <Link2 className="size-3" />
              {i.task ? <Link href={`/tarefas?t=${i.task.id}`} className="hover:underline">{i.task.title}</Link> : null}
              {i.task && i.project ? " · " : ""}
              {i.project}
            </span>
          )}
          {conflict && <Badge variant="warning"><AlertTriangle className="size-3" /> Conflito de horário</Badge>}
        </div>
      </div>
      <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-start">
        <Select aria-label={`Status de ${i.title}`} className="h-8 w-[132px] text-xs" value={i.status} onChange={(e) => onStatus(e.target.value as RoutineStatusKey)}>
          {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </Select>
        <div className="flex">
          <Button variant="ghost" size="icon" className="size-8" aria-label={`Editar ${i.title}`} onClick={onEdit}><Pencil /></Button>
          <Button variant="ghost" size="icon" className="size-8" aria-label={`Duplicar ${i.title}`} onClick={onDuplicate}><Copy /></Button>
          {canTransfer && <Button variant="ghost" size="icon" className="size-8" aria-label={`Transferir ${i.title}`} onClick={onTransfer}><ArrowRight /></Button>}
          <Button variant="ghost" size="icon" className="size-8" aria-label={`Excluir ${i.title}`} onClick={onDelete}><Trash2 /></Button>
        </div>
      </div>
    </li>
  );
}

function TransferDialog({ item, onClose }: { item: RoutineItemView; onClose: () => void }) {
  const run = useRun();
  const [to, setTo] = React.useState(addDaysYmd(item.date, 1));
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Transferir “{item.title}”</DialogTitle>
          <DialogDescription>Ela sai deste dia (o histórico fica registrado) e aparece como pendente no novo dia.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const r = await run(transferRoutineItemsAction([item.id], to));
            setBusy(false);
            if (r.ok) onClose();
          }}
        >
          <Field label="Transferir para" htmlFor="tr-to"><Input id="tr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} required /></Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={busy || !to || to === item.date}><ArrowRight /> Transferir</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
