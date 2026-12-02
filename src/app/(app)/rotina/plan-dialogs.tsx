"use client";

import * as React from "react";
import { ArrowRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/misc";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Label, Textarea } from "@/components/ui/form-controls";
import { useConfirm } from "@/components/ui/confirm";
import { addDaysYmd, formatYmdBR } from "@/lib/dates";
import { durationLabel, freeSlots, isDone, isVisible, sortDay, STATUS_LABEL, toMinutes } from "@/lib/routine";
import type { DayPlanView } from "@/server/routine";
import { useRun, type RoutineItemView } from "./shared";
import { createRoutineItemAction, saveDayPlanAction, saveDayReviewAction, transferRoutineItemsAction } from "./actions";

const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
const open = (i: RoutineItemView) => i.status === "PENDING" || i.status === "IN_PROGRESS";
const label = (i: RoutineItemView) => `${i.startTime ? `${i.startTime} — ` : ""}${i.title}`;

/** Planejar meu dia: 3 prioridades, tarefas extraordinárias, expediente, horários livres, pendências e observações. */
export function PlanDialog({ date, plan, items, onClose }: { date: string; plan: DayPlanView | null; items: RoutineItemView[]; onClose: () => void }) {
  const run = useRun();
  const p = plan?.priorities ?? [];
  const [v, setV] = React.useState({ priorities: [p[0] ?? "", p[1] ?? "", p[2] ?? ""], notes: plan?.notes ?? "", dayStart: plan?.dayStart ?? "06:00", dayEnd: plan?.dayEnd ?? "22:00" });
  const [extra, setExtra] = React.useState({ title: "", startTime: "" });
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const visible = sortDay(items.filter(isVisible));
  const extras = visible.filter((i) => i.isExtra);
  const pending = visible.filter(open);
  const okHours = hhmm.test(v.dayStart) && hhmm.test(v.dayEnd) && toMinutes(v.dayEnd) > toMinutes(v.dayStart);
  const slots = okHours ? freeSlots(visible, v.dayStart, v.dayEnd) : [];

  const addExtra = async () => {
    if (!extra.title.trim()) return;
    const r = await run(createRoutineItemAction({ date, title: extra.title.trim(), startTime: extra.startTime || null, isExtra: true }));
    if (r.ok) setExtra({ title: "", startTime: "" });
  };

  const save = async () => {
    if (!okHours) return setError("O fim do expediente precisa ser depois do início.");
    setBusy(true);
    const r = await run(saveDayPlanAction(date, { priorities: v.priorities.map((x) => x.trim()).filter(Boolean), notes: v.notes.trim() || null, dayStart: v.dayStart, dayEnd: v.dayEnd }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Planejar meu dia</DialogTitle>
          <DialogDescription>{formatYmdBR(date)}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>Minhas 3 principais prioridades</Label>
            {v.priorities.map((x, k) => (
              <Input
                key={k}
                aria-label={`Prioridade ${k + 1}`}
                placeholder={`${k + 1}ª prioridade`}
                value={x}
                maxLength={200}
                onChange={(e) => setV((s) => ({ ...s, priorities: s.priorities.map((y, j) => (j === k ? e.target.value : y)) }))}
              />
            ))}
          </div>
          <div className="grid gap-2">
            <Label>Tarefas extraordinárias</Label>
            {extras.length > 0 && (
              <ul className="list-disc pl-5 text-sm">
                {extras.map((i) => <li key={i.id}>{label(i)}</li>)}
              </ul>
            )}
            <div className="flex gap-2">
              <Input aria-label="Nova tarefa extraordinária" placeholder="O que surgiu hoje?" value={extra.title} maxLength={200} onChange={(e) => setExtra((s) => ({ ...s, title: e.target.value }))} />
              <Input aria-label="Horário da tarefa extraordinária" type="time" className="w-28" value={extra.startTime} onChange={(e) => setExtra((s) => ({ ...s, startTime: e.target.value }))} />
              <Button type="button" variant="outline" size="icon" aria-label="Adicionar tarefa extraordinária" onClick={addExtra} disabled={!extra.title.trim()}><Plus /></Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Início do expediente" htmlFor="pl-start"><Input id="pl-start" type="time" value={v.dayStart} onChange={(e) => setV((s) => ({ ...s, dayStart: e.target.value }))} /></Field>
            <Field label="Fim do expediente" htmlFor="pl-end"><Input id="pl-end" type="time" value={v.dayEnd} onChange={(e) => setV((s) => ({ ...s, dayEnd: e.target.value }))} /></Field>
          </div>
          <div className="grid gap-1">
            <Label>Horários livres</Label>
            {!slots.length ? (
              <p className="text-sm text-muted-foreground">Nenhuma janela livre de 15 min ou mais.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5" data-testid="plan-free-slots">
                {slots.map((s) => <span key={s.start} className="rounded-md border border-border px-2 py-0.5 text-xs tabular">{s.start}–{s.end} ({durationLabel(s.start, s.end)})</span>)}
              </div>
            )}
            <p className="text-xs text-muted-foreground">Para reorganizar, arraste as atividades na lista do dia ou mude o horário de cada uma.</p>
          </div>
          <div className="grid gap-1">
            <Label>O que está pendente</Label>
            {!pending.length ? (
              <p className="text-sm text-muted-foreground">Nada pendente.</p>
            ) : (
              <ul className="list-disc pl-5 text-sm">
                {pending.map((i) => <li key={i.id}>{label(i)} <span className="text-xs text-muted-foreground">({STATUS_LABEL[i.status]})</span></li>)}
              </ul>
            )}
          </div>
          <Field label="Observações" htmlFor="pl-notes"><Textarea id="pl-notes" rows={3} value={v.notes} maxLength={4000} onChange={(e) => setV((s) => ({ ...s, notes: e.target.value }))} /></Field>
          {error && <p role="alert" className="rounded-md bg-danger-soft p-2 text-sm text-danger">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          <Button onClick={save} disabled={busy}>Salvar planejamento</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Revisão do fim do dia, com transferência de pendentes (só depois de confirmar). */
export function ReviewDialog({ date, plan, items, onClose }: { date: string; plan: DayPlanView | null; items: RoutineItemView[]; onClose: () => void }) {
  const run = useRun();
  const confirm = useConfirm();
  const visible = sortDay(items.filter(isVisible));
  const done = visible.filter(isDone);
  const pending = visible.filter(open);
  const [sel, setSel] = React.useState<Set<string>>(() => new Set(pending.map((i) => i.id)));
  const [dest, setDest] = React.useState(addDaysYmd(date, 1));
  const [v, setV] = React.useState({ achievement: plan?.achievement ?? "", tomorrowPriority: plan?.tomorrowPriority ?? "", reviewNotes: plan?.reviewNotes ?? "", carry: true });
  const [busy, setBusy] = React.useState(false);

  const transfer = async () => {
    const ids = pending.filter((i) => sel.has(i.id)).map((i) => i.id);
    const ok = await confirm({
      title: `Transferir ${ids.length === 1 ? "1 atividade" : `${ids.length} atividades`} para ${formatYmdBR(dest)}?`,
      description: "Elas saem deste dia (o histórico fica registrado) e aparecem como pendentes no novo dia.",
      confirmLabel: "Transferir",
    });
    if (!ok) return;
    const r = await run(transferRoutineItemsAction(ids, dest));
    if (r.ok) setSel(new Set());
  };

  const save = async () => {
    setBusy(true);
    const r = await run(
      saveDayReviewAction(date, { achievement: v.achievement.trim() || null, tomorrowPriority: v.tomorrowPriority.trim() || null, reviewNotes: v.reviewNotes.trim() || null, carryToTomorrow: v.carry }),
    );
    setBusy(false);
    if (r.ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Revisão do dia</DialogTitle>
          <DialogDescription>{formatYmdBR(date)}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1">
            <Label>O que foi concluído?</Label>
            {!done.length ? <p className="text-sm text-muted-foreground">Nada concluído.</p> : <ul className="list-disc pl-5 text-sm">{done.map((i) => <li key={i.id}>{i.title}</li>)}</ul>}
          </div>
          <div className="grid gap-1">
            <Label>O que ficou pendente?</Label>
            {!pending.length ? (
              <p className="text-sm text-muted-foreground">Nada pendente.</p>
            ) : (
              <>
                <ul className="grid gap-1">
                  {pending.map((i) => (
                    <li key={i.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        aria-label={`Transferir ${i.title}`}
                        checked={sel.has(i.id)}
                        onChange={() =>
                          setSel((s) => {
                            const n = new Set(s);
                            if (n.has(i.id)) n.delete(i.id);
                            else n.add(i.id);
                            return n;
                          })
                        }
                      />
                      {label(i)}
                    </li>
                  ))}
                </ul>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Label htmlFor="rv-dest" className="text-xs">Transferir para</Label>
                  <Input id="rv-dest" type="date" className="h-8 w-40" value={dest} onChange={(e) => setDest(e.target.value)} />
                  <Button size="sm" variant="outline" disabled={!sel.size || !dest || dest === date} onClick={transfer}>
                    <ArrowRight /> Transferir {sel.size === 1 ? "1 pendente" : `${sel.size} pendentes`}
                  </Button>
                </div>
              </>
            )}
          </div>
          <Field label="Qual foi a principal conquista?" htmlFor="rv-ach"><Textarea id="rv-ach" rows={2} value={v.achievement} maxLength={2000} onChange={(e) => setV((s) => ({ ...s, achievement: e.target.value }))} /></Field>
          <div className="grid gap-1">
            <Field label="O que preciso priorizar amanhã?" htmlFor="rv-next"><Input id="rv-next" value={v.tomorrowPriority} maxLength={200} onChange={(e) => setV((s) => ({ ...s, tomorrowPriority: e.target.value }))} /></Field>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Checkbox checked={v.carry} onChange={(e) => setV((s) => ({ ...s, carry: e.target.checked }))} /> Adicionar às prioridades de amanhã
            </label>
          </div>
          <Field label="Anotações" htmlFor="rv-notes"><Textarea id="rv-notes" rows={2} value={v.reviewNotes} maxLength={4000} onChange={(e) => setV((s) => ({ ...s, reviewNotes: e.target.value }))} /></Field>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          <Button onClick={save} disabled={busy}>Salvar revisão</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
