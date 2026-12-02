"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { PRIORITY_LABEL, type PriorityKey } from "@/components/priority";
import { FREQUENCY_LABEL, STATUS_LABEL, STATUS_ORDER, toMinutes, type FrequencyKey, type RoutineStatusKey } from "@/lib/routine";
import { WeekdayPicker, type RecurrenceView, type Result, type RoutineItemView, type Support } from "./shared";
import { createRecurrenceAction, createRoutineItemAction, updateRecurrenceAction, updateRoutineItemAction } from "./actions";

type Mode = { kind: "new"; date: string } | { kind: "edit"; item: RoutineItemView } | { kind: "recurrence"; recurrence: RecurrenceView | null; today: string };

type Values = {
  title: string;
  date: string;
  categoryId: string;
  startTime: string;
  endTime: string;
  priority: PriorityKey;
  status: RoutineStatusKey;
  workspaceId: string;
  taskId: string;
  project: string;
  notes: string;
  frequency: FrequencyKey | "NONE";
  weekdays: number[];
  interval: string;
  dayOfMonth: string;
  startDate: string;
  endDate: string;
};

function initial(mode: Mode): Values {
  const base: Values = {
    title: "", date: "", categoryId: "", startTime: "", endTime: "", priority: "MEDIUM", status: "PENDING", workspaceId: "", taskId: "", project: "", notes: "",
    frequency: "NONE", weekdays: [], interval: "1", dayOfMonth: "", startDate: "", endDate: "",
  };
  if (mode.kind === "new") return { ...base, date: mode.date };
  const src = mode.kind === "edit" ? mode.item : mode.recurrence;
  const v: Values = src
    ? {
        ...base,
        title: src.title,
        categoryId: src.categoryId ?? "",
        startTime: src.startTime ?? "",
        endTime: src.endTime ?? "",
        priority: src.priority,
        workspaceId: src.workspaceId ?? "",
        taskId: src.taskId ?? "",
        project: src.project ?? "",
        notes: src.notes ?? "",
      }
    : base;
  if (mode.kind === "edit") return { ...v, date: mode.item.date, status: mode.item.status };
  const r = mode.recurrence;
  return r
    ? { ...v, frequency: r.frequency, weekdays: r.weekdays, interval: String(r.interval), dayOfMonth: r.dayOfMonth ? String(r.dayOfMonth) : "", startDate: r.startDate, endDate: r.endDate ?? "" }
    : { ...v, frequency: "DAILY", startDate: mode.today };
}

/** Erro mostrado dentro do diálogo antes de enviar (o servidor valida de novo). */
function localError(v: Values, mode: Mode): string | null {
  if (!v.title.trim()) return "Informe a atividade.";
  if (v.endTime && !v.startTime) return "Informe o horário de início.";
  if (v.startTime && v.endTime && toMinutes(v.endTime) <= toMinutes(v.startTime)) return "O término precisa ser depois do início.";
  const repeating = mode.kind === "recurrence" || (mode.kind === "new" && v.frequency !== "NONE");
  if (repeating) {
    if (v.frequency === "DAYS_OF_WEEK" && !v.weekdays.length) return "Escolha pelo menos um dia da semana.";
    const n = Number(v.interval || 1);
    if (!Number.isInteger(n) || n < 1 || n > 365) return "Use um número entre 1 e 365.";
    if (v.dayOfMonth && (Number(v.dayOfMonth) < 1 || Number(v.dayOfMonth) > 31)) return "Dia entre 1 e 31.";
    const start = mode.kind === "recurrence" ? v.startDate : v.date;
    if (v.endDate && start && v.endDate < start) return "O fim da repetição precisa ser depois do início.";
  }
  return null;
}

/** Criar/editar atividade da rotina, ou criar/editar uma recorrência. */
export function ActivityDialog({ mode, support, onClose, onDelete }: { mode: Mode; support: Support; onClose: () => void; onDelete?: () => void }) {
  const router = useRouter();
  const [v, setV] = React.useState<Values>(() => initial(mode));
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const set = <K extends keyof Values>(k: K, val: Values[K]) => setV((s) => ({ ...s, [k]: val }));
  const isRecurrence = mode.kind === "recurrence";
  const showRepeat = mode.kind === "new" || isRecurrence;
  const freq = v.frequency;

  const title =
    mode.kind === "new" ? "Nova atividade" : mode.kind === "edit" ? (mode.item.recurrenceId ? "Editar atividade (só este dia)" : "Editar atividade") : mode.recurrence ? "Editar recorrência" : "Nova recorrência";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = localError(v, mode);
    setError(err);
    if (err) return;
    const common = {
      title: v.title,
      startTime: v.startTime || null,
      endTime: v.endTime || null,
      notes: v.notes || null,
      workspaceId: v.workspaceId || null,
      categoryId: v.categoryId || null,
      taskId: v.taskId || null,
      priority: v.priority,
      project: v.project || null,
    };
    const repeat =
      freq === "NONE"
        ? null
        : { frequency: freq, weekdays: v.weekdays, interval: Number(v.interval || 1), dayOfMonth: v.dayOfMonth ? Number(v.dayOfMonth) : null, endDate: v.endDate || null };
    setBusy(true);
    let r: Result;
    if (mode.kind === "new") r = await createRoutineItemAction({ ...common, date: v.date, repeat });
    else if (mode.kind === "edit") r = await updateRoutineItemAction(mode.item.id, { ...common, date: v.date, status: v.status });
    else {
      const input = { ...common, ...repeat!, startDate: v.startDate };
      r = mode.recurrence ? await updateRecurrenceAction(mode.recurrence.id, input) : await createRecurrenceAction(input);
    }
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.message) toast.success(r.message);
    router.refresh();
    onClose();
  };

  const tasks = support.tasks;
  const currentTask = mode.kind === "edit" ? mode.item.task : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {mode.kind === "edit" && mode.item.recurrenceId && (
            <DialogDescription>Esta atividade é recorrente. Para mudar todas as próximas, use “Recorrências”.</DialogDescription>
          )}
          {isRecurrence && <DialogDescription>Cada dia ganha a própria ocorrência. Editar muda só os próximos dias ainda pendentes.</DialogDescription>}
        </DialogHeader>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={submit} noValidate>
          <Field label="Atividade" htmlFor="ac-title" className="sm:col-span-2">
            <Input id="ac-title" value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={200} autoFocus />
          </Field>
          {!isRecurrence && (
            <Field label={mode.kind === "new" ? "Dia (ou início da repetição)" : "Dia"} htmlFor="ac-date">
              <Input id="ac-date" type="date" value={v.date} onChange={(e) => set("date", e.target.value)} required />
            </Field>
          )}
          <Field label="Categoria" htmlFor="ac-cat">
            <Select id="ac-cat" value={v.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
              <option value="">Sem categoria</option>
              {support.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Início" htmlFor="ac-start">
            <Input id="ac-start" type="time" value={v.startTime} onChange={(e) => set("startTime", e.target.value)} />
          </Field>
          <Field label="Término" htmlFor="ac-end">
            <Input id="ac-end" type="time" value={v.endTime} onChange={(e) => set("endTime", e.target.value)} />
          </Field>
          <Field label="Prioridade" htmlFor="ac-prio">
            <Select id="ac-prio" value={v.priority} onChange={(e) => set("priority", e.target.value as PriorityKey)}>
              {(Object.keys(PRIORITY_LABEL) as PriorityKey[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </Select>
          </Field>
          {mode.kind === "edit" && (
            <Field label="Status" htmlFor="ac-status">
              <Select id="ac-status" value={v.status} onChange={(e) => set("status", e.target.value as RoutineStatusKey)}>
                {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Ambiente" htmlFor="ac-ws" hint="TURBO, Pessoal ou Mentoria (opcional).">
            <Select id="ac-ws" value={v.workspaceId} onChange={(e) => set("workspaceId", e.target.value)}>
              <option value="">Nenhum</option>
              {support.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </Select>
          </Field>
          <Field label="Tarefa vinculada" htmlFor="ac-task">
            <Select id="ac-task" value={v.taskId} onChange={(e) => set("taskId", e.target.value)}>
              <option value="">Nenhuma</option>
              {currentTask && !tasks.some((t) => t.id === currentTask.id) && <option value={currentTask.id}>{currentTask.title}</option>}
              {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </Select>
          </Field>
          <Field label="Projeto" htmlFor="ac-proj">
            <Input id="ac-proj" list="ac-proj-list" value={v.project} onChange={(e) => set("project", e.target.value)} placeholder="Opcional" maxLength={120} />
            <datalist id="ac-proj-list">{support.projects.map((p) => <option key={p} value={p} />)}</datalist>
          </Field>
          <Field label="Descrição" htmlFor="ac-notes" className="sm:col-span-2">
            <Textarea id="ac-notes" rows={3} value={v.notes} onChange={(e) => set("notes", e.target.value)} maxLength={2000} />
          </Field>

          {showRepeat && (
            <fieldset className="grid gap-3 rounded-lg border border-border p-3 sm:col-span-2 sm:grid-cols-2">
              <legend className="px-1 text-xs font-medium text-muted-foreground">Repetição</legend>
              <Field label="Repetição" htmlFor="ac-freq" className="sm:col-span-2">
                <Select id="ac-freq" value={freq} onChange={(e) => set("frequency", e.target.value as Values["frequency"])}>
                  {!isRecurrence && <option value="NONE">Não repete</option>}
                  {(Object.keys(FREQUENCY_LABEL) as FrequencyKey[]).map((f) => <option key={f} value={f}>{FREQUENCY_LABEL[f]}</option>)}
                </Select>
              </Field>
              {(freq === "DAYS_OF_WEEK" || freq === "WEEKLY") && (
                <div className="sm:col-span-2"><WeekdayPicker value={v.weekdays} onChange={(d) => set("weekdays", d)} /></div>
              )}
              {(freq === "WEEKLY" || freq === "MONTHLY" || freq === "INTERVAL") && (
                <Field label="A cada quantos(as)" htmlFor="ac-int" hint={freq === "WEEKLY" ? "Semanas." : freq === "MONTHLY" ? "Meses." : "Dias."}>
                  <Input id="ac-int" type="number" min={1} max={365} value={v.interval} onChange={(e) => set("interval", e.target.value)} />
                </Field>
              )}
              {freq === "MONTHLY" && (
                <Field label="Dia do mês" htmlFor="ac-dom" hint="Vazio = mesmo dia do início. 31 vira o último dia em meses menores.">
                  <Input id="ac-dom" type="number" min={1} max={31} value={v.dayOfMonth} onChange={(e) => set("dayOfMonth", e.target.value)} />
                </Field>
              )}
              {isRecurrence && (
                <Field label="Começa em" htmlFor="ac-sd">
                  <Input id="ac-sd" type="date" value={v.startDate} onChange={(e) => set("startDate", e.target.value)} required />
                </Field>
              )}
              {freq !== "NONE" && (
                <Field label={isRecurrence ? "Termina em (opcional)" : "Repetir até (opcional)"} htmlFor="ac-ed">
                  <Input id="ac-ed" type="date" value={v.endDate} onChange={(e) => set("endDate", e.target.value)} />
                </Field>
              )}
            </fieldset>
          )}

          {error && <p role="alert" className="rounded-md bg-danger-soft p-2 text-sm text-danger sm:col-span-2">{error}</p>}
          <DialogFooter className="sm:col-span-2">
            {onDelete && (
              <Button type="button" variant="ghost" className="mr-auto text-danger" onClick={onDelete}><Trash2 /> Excluir</Button>
            )}
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={busy}>Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export type ActivityDialogMode = Mode;
