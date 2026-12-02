"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth/current";
import { run } from "@/server/errors";
import * as scripts from "@/server/scripts";
import type { ScriptStatusKey } from "@/lib/scripts";

function refresh() {
  revalidatePath("/roteiros");
  revalidatePath("/agenda");
  revalidatePath("/");
}

export async function createScriptAction(input: scripts.ScriptInput) {
  const u = await requireUser();
  const r = await run(() => scripts.createScript(u.id, input), "Roteiro salvo.");
  if (r.ok) refresh();
  return r;
}

export async function updateScriptAction(id: string, input: scripts.ScriptInput) {
  const u = await requireUser();
  const r = await run(() => scripts.updateScript(u.id, id, input), "Roteiro salvo.");
  if (r.ok) refresh();
  return r;
}

export async function setScriptStatusAction(id: string, status: ScriptStatusKey) {
  const u = await requireUser();
  const r = await run(() => scripts.setScriptStatus(u.id, id, status), "Status atualizado.");
  if (r.ok) refresh();
  return r;
}

export async function setScriptPostDateAction(id: string, postDate: string | null) {
  const u = await requireUser();
  const r = await run(() => scripts.setScriptPostDate(u.id, id, postDate), postDate ? "Postagem remarcada." : "Dia da postagem removido.");
  if (r.ok) refresh();
  return r;
}

export async function deleteScriptAction(id: string) {
  const u = await requireUser();
  const r = await run(() => scripts.deleteScript(u.id, id), "Roteiro excluído.");
  if (r.ok) refresh();
  return r;
}
