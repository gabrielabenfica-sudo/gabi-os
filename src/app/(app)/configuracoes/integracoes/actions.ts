"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth/current";
import { run } from "@/server/errors";
import * as google from "@/server/integrations/google-calendar";

async function act<T>(fn: (userId: string, tz: string) => Promise<T>, message?: string) {
  const u = await requireUser();
  const r = await run(() => fn(u.id, u.timezone), message);
  revalidatePath("/", "layout");
  return r;
}

export const updateCalendarAction = async (id: string, input: { selected?: boolean; workspaceId?: string | null }) => act((u) => google.updateExternalCalendar(u, id, input).then(() => null), "Calendário atualizado.");
export const refreshCalendarsAction = async (connectionId: string) => act((u) => google.refreshCalendarList(u, connectionId), "Lista de calendários atualizada.");
export const syncGoogleAction = async (connectionId: string) => act((u, tz) => google.syncGoogleConnection(u, connectionId, tz), "Sincronização concluída.");
export const disconnectGoogleAction = async (connectionId: string) => act((u) => google.disconnectGoogle(u, connectionId), "Google Calendar desconectado.");

/** Chamada ao abrir a agenda: sincroniza o Google se a última vez foi há mais de 10 min. */
export async function syncCalendarsIfStaleAction() {
  const u = await requireUser();
  const r = await run(() => google.syncGoogleIfStale(u.id, u.timezone));
  return r.ok ? r.data : { synced: false, changed: false };
}
