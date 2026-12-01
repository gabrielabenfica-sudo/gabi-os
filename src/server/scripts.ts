import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { audit } from "@/server/audit";
import { accessibleWorkspaceIds, requireWorkspaceAccess } from "@/server/workspaces";
import { dateToYmd, ymdToDate } from "@/lib/dates";
import { SCRIPT_FORMATS, SCRIPT_STATUSES, type ScriptFormatKey, type ScriptStatusKey } from "@/lib/scripts";

/**
 * Roteiros de vídeo: título, gancho, texto, formato, status e o dia da postagem.
 * Ficam no módulo "content" das permissões da equipe.
 */

const MODULE = "content" as const;
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

export const scriptSchema = z.object({
  workspaceId: z.string().min(1, "Escolha o ambiente."),
  title: z.string().trim().min(1, "Dê um nome para o roteiro.").max(200),
  hook: optionalText(500),
  body: optionalText(50_000),
  format: z.enum(SCRIPT_FORMATS.map((f) => f.value) as [ScriptFormatKey, ...ScriptFormatKey[]]).default("REELS"),
  status: z.enum(SCRIPT_STATUSES.map((s) => s.value) as [ScriptStatusKey, ...ScriptStatusKey[]]).default("IDEA"),
  postDate: ymd.nullable().optional(),
});
export type ScriptInput = z.input<typeof scriptSchema>;

export type ScriptView = {
  id: string;
  workspace: { id: string; name: string; color: string };
  title: string;
  hook: string | null;
  body: string | null;
  format: ScriptFormatKey;
  status: ScriptStatusKey;
  postDate: string | null;
  updatedAt: string;
};

const include = { workspace: { select: { id: true, name: true, color: true } } } as const;
type Row = Prisma.ScriptGetPayload<{ include: typeof include }>;

function toView(r: Row): ScriptView {
  return {
    id: r.id,
    workspace: r.workspace,
    title: r.title,
    hook: r.hook,
    body: r.body,
    format: r.format,
    status: r.status,
    postDate: r.postDate ? dateToYmd(r.postDate) : null,
    updatedAt: r.updatedAt.toISOString(),
  };
}

export type ScriptFilter = {
  workspaceIds?: string[] | "all";
  /** Só roteiros com dia de postagem dentro do intervalo (inclusive) */
  from?: string;
  to?: string;
};

export async function listScripts(userId: string, filter: ScriptFilter = {}): Promise<ScriptView[]> {
  const allowed = await accessibleWorkspaceIds(userId, MODULE);
  const ids = !filter.workspaceIds || filter.workspaceIds === "all" ? allowed : filter.workspaceIds.filter((id) => allowed.includes(id));
  const where: Prisma.ScriptWhereInput = { workspaceId: { in: ids }, deletedAt: null };
  if (filter.from || filter.to) {
    where.postDate = {
      ...(filter.from ? { gte: ymdToDate(ymd.parse(filter.from)) } : {}),
      ...(filter.to ? { lte: ymdToDate(ymd.parse(filter.to)) } : {}),
    };
  }
  const rows = await db.script.findMany({ where, include, orderBy: [{ postDate: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }] });
  return rows.map(toView);
}

async function loadScript(userId: string, id: string, write: boolean) {
  const row = await db.script.findFirst({ where: { id, deletedAt: null }, include });
  if (!row) throw new NotFoundError("Roteiro");
  await requireWorkspaceAccess(userId, row.workspaceId, { module: MODULE, write });
  return row;
}

export async function getScript(userId: string, id: string): Promise<ScriptView> {
  return toView(await loadScript(userId, id, false));
}

function toData(d: z.output<typeof scriptSchema>) {
  return {
    workspaceId: d.workspaceId,
    title: d.title,
    hook: d.hook,
    body: d.body,
    format: d.format,
    status: d.status,
    postDate: d.postDate ? ymdToDate(d.postDate) : null,
  };
}

export async function createScript(userId: string, input: ScriptInput): Promise<ScriptView> {
  const d = scriptSchema.parse(input);
  await requireWorkspaceAccess(userId, d.workspaceId, { module: MODULE, write: true });
  const row = await db.script.create({ data: toData(d), include });
  await audit({ userId, workspaceId: row.workspaceId, entity: "Script", entityId: row.id, action: "create", after: row });
  return toView(row);
}

export async function updateScript(userId: string, id: string, input: ScriptInput): Promise<ScriptView> {
  const before = await loadScript(userId, id, true);
  const d = scriptSchema.parse(input);
  // Mudar de ambiente exige permissão de escrita no novo também
  if (d.workspaceId !== before.workspaceId) await requireWorkspaceAccess(userId, d.workspaceId, { module: MODULE, write: true });
  const row = await db.script.update({ where: { id }, data: toData(d), include });
  await audit({ userId, workspaceId: row.workspaceId, entity: "Script", entityId: id, action: "update", before, after: row });
  return toView(row);
}

/** Muda só o status (por ação da usuária, ex.: marcar como postado na agenda). */
export async function setScriptStatus(userId: string, id: string, status: ScriptStatusKey): Promise<ScriptView> {
  const before = await loadScript(userId, id, true);
  const s = scriptSchema.shape.status.parse(status);
  const row = await db.script.update({ where: { id }, data: { status: s }, include });
  await audit({ userId, workspaceId: row.workspaceId, entity: "Script", entityId: id, action: "status", before: { status: before.status }, after: { status: s } });
  return toView(row);
}

/** Muda só o dia de postagem (arrastar na agenda de postagens). */
export async function setScriptPostDate(userId: string, id: string, postDate: string | null): Promise<ScriptView> {
  const before = await loadScript(userId, id, true);
  const day = postDate ? ymd.parse(postDate) : null;
  const row = await db.script.update({ where: { id }, data: { postDate: day ? ymdToDate(day) : null }, include });
  await audit({ userId, workspaceId: row.workspaceId, entity: "Script", entityId: id, action: "reschedule", before: { postDate: before.postDate }, after: { postDate: row.postDate } });
  return toView(row);
}

export async function deleteScript(userId: string, id: string) {
  const before = await loadScript(userId, id, true);
  await db.script.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit({ userId, workspaceId: before.workspaceId, entity: "Script", entityId: id, action: "delete" });
}

/** Roteiros escolhidos para o PDF, na ordem pedida, sem excluídos nem de ambientes sem acesso. */
export async function scriptsForExport(userId: string, ids: string[]): Promise<ScriptView[]> {
  const allowed = await accessibleWorkspaceIds(userId, MODULE);
  const rows = await db.script.findMany({ where: { id: { in: ids }, workspaceId: { in: allowed }, deletedAt: null }, include });
  const byId = new Map(rows.map((r) => [r.id, toView(r)]));
  return [...new Set(ids)].map((id) => byId.get(id)).filter((v): v is ScriptView => !!v);
}
