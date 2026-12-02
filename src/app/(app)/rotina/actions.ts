"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth/current";
import { run } from "@/server/errors";
import * as routine from "@/server/routine";
import { formatYmdBR, todayYmd } from "@/lib/dates";
import type { RoutineStatusKey } from "@/lib/routine";

type U = Awaited<ReturnType<typeof requireUser>>;

async function act<T>(fn: (u: U) => Promise<T>, message?: string | ((r: T) => string | undefined)) {
  const u = await requireUser();
  const r = await run(() => fn(u));
  if (r.ok) {
    revalidatePath("/rotina");
    if (message) r.message = typeof message === "function" ? message(r.data) : message;
  }
  return r;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
const today = (u: U) => todayYmd(u.timezone);

// ─── Atividades ────────────────────────────────────────────────

export type NewItemInput = routine.RoutineItemInput & {
  /** Repetição: sem valor = não repete */
  repeat?: Pick<routine.RecurrenceInput, "frequency" | "weekdays" | "interval" | "dayOfMonth" | "endDate"> | null;
};

/** Nova atividade: avulsa, ou recorrente (cada dia ganha a própria ocorrência). */
export const createRoutineItemAction = async ({ repeat, ...input }: NewItemInput) =>
  act(
    async (u) => {
      if (!repeat) return { recurring: false, id: (await routine.createRoutineItem(u.id, input)).id };
      const { date, status: _s, isExtra: _e, ...rest } = input;
      const rec = await routine.createRecurrence(u.id, { ...rest, ...repeat, startDate: date });
      await routine.ensureOccurrences(u.id, [[date, date]], today(u));
      return { recurring: true, id: rec.id };
    },
    (r) => (r.recurring ? "Atividade recorrente criada. Cada dia terá sua própria ocorrência." : "Atividade salva."),
  );
export const updateRoutineItemAction = async (id: string, input: routine.RoutineItemInput) => act((u) => routine.updateRoutineItem(u.id, id, input).then(() => null), "Atividade salva.");
export const setRoutineStatusAction = async (id: string, status: RoutineStatusKey) =>
  act((u) => routine.setRoutineItemStatus(u.id, id, status).then(() => null), status === "DONE" ? "Atividade concluída." : undefined);
export const deleteRoutineItemAction = async (id: string) =>
  act((u) => routine.deleteRoutineItem(u.id, id), (r) => (r === "removed" ? "Ocorrência removida deste dia." : "Atividade excluída."));
export const duplicateRoutineItemAction = async (id: string) => act((u) => routine.duplicateRoutineItem(u.id, id).then(() => null), "Atividade duplicada.");
export const moveRoutineItemAction = async (id: string, patch: { date?: string; position?: number }) =>
  act((u) => routine.moveRoutineItem(u.id, id, patch).then(() => null), patch.date ? `Atividade movida para ${formatYmdBR(patch.date).slice(0, 5)}.` : undefined);
export const transferRoutineItemsAction = async (ids: string[], to: string) =>
  act((u) => routine.transferRoutineItems(u.id, ids, to), (n) => `${plural(n, "atividade transferida", "atividades transferidas")} para ${formatYmdBR(to)}.`);
export const clearRoutineDayAction = async (date: string) => act((u) => routine.clearRoutineDay(u.id, date), "Rotina do dia apagada.");
export const copyRoutineDayAction = async (from: string, to: string) =>
  act((u) => routine.copyRoutineDay(u.id, from, to), (n) => (n ? `${plural(n, "atividade copiada", "atividades copiadas")}.` : "Essas atividades já estavam na rotina."));
export const saveDayAsRecurrenceAction = async (date: string, weekdays: number[]) =>
  act((u) => routine.saveDayAsRecurrence(u.id, date, weekdays, today(u)), (n) => (n ? `${plural(n, "recorrência criada", "recorrências criadas")}.` : "Recorrências atualizadas."));

// ─── Recorrências ──────────────────────────────────────────────

export const createRecurrenceAction = async (input: routine.RecurrenceInput) => act((u) => routine.createRecurrence(u.id, input).then(() => null), "Recorrência criada.");
export const updateRecurrenceAction = async (id: string, input: routine.RecurrenceInput) =>
  act((u) => routine.updateRecurrence(u.id, id, input, today(u)).then(() => null), "Recorrência atualizada para os próximos dias.");
export const endRecurrenceAction = async (id: string, remove = false) =>
  act((u) => routine.endRecurrence(u.id, id, today(u), { delete: remove }), remove ? "Recorrência excluída. O histórico foi mantido." : "Recorrência encerrada. O histórico foi mantido.");
export const reactivateRecurrenceAction = async (id: string) => act((u) => routine.reactivateRecurrence(u.id, id, today(u)).then(() => null), "Recorrência reativada.");

// ─── Categorias ────────────────────────────────────────────────

export const createCategoryAction = async (input: routine.CategoryInput) => act((u) => routine.createCategory(u.id, input).then(() => null), "Categoria criada.");
export const updateCategoryAction = async (id: string, input: routine.CategoryInput) => act((u) => routine.updateCategory(u.id, id, input).then(() => null), "Categoria salva.");
export const deleteCategoryAction = async (id: string) => act((u) => routine.deleteCategory(u.id, id), "Categoria excluída.");
export const createSuggestedCategoriesAction = async () =>
  act((u) => routine.createSuggestedCategories(u.id), (n) => (n ? "Categorias sugeridas criadas. Edite como quiser." : "As categorias sugeridas já existem."));

// ─── Plano e revisão do dia ────────────────────────────────────

export const saveDayPlanAction = async (date: string, input: routine.DayPlanInput) => act((u) => routine.saveDayPlan(u.id, date, input).then(() => null), "Planejamento salvo.");
export const saveDayReviewAction = async (date: string, input: routine.DayReviewInput) => act((u) => routine.saveDayReview(u.id, date, input).then(() => null), "Revisão do dia salva.");
