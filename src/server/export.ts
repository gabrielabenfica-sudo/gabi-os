import { db } from "@/server/db";

export const EXPORT_FORMAT_VERSION = 3;

/**
 * Exporta todos os dados da usuária e dos ambientes de que ela é dona.
 * Nunca inclui hash de senha, tokens de sessão ou tokens de integração.
 */
export async function exportUserData(userId: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, name: true, email: true, timezone: true, theme: true, appName: true, createdAt: true },
  });
  const workspaces = await db.workspace.findMany({ where: { ownerId: userId }, orderBy: { position: "asc" } });
  const ids = workspaces.map((w) => w.id);
  const inWs = { workspaceId: { in: ids } };

  const [
    projects, taskStatuses, tasks, labels, events, noteFolders, notes, goals, habits, scripts, attachments,
  ] = await Promise.all([
    db.project.findMany({ where: inWs }),
    db.taskStatus.findMany({ where: inWs }),
    db.task.findMany({ where: inWs, include: { checklist: true, comments: true, labels: true, timeEntries: true, history: true, completions: true } }),
    db.label.findMany({ where: inWs }),
    db.calendarEvent.findMany({ where: inWs }),
    db.noteFolder.findMany({ where: inWs }),
    db.note.findMany({ where: inWs, include: { links: true } }),
    db.goal.findMany({ where: inWs, include: { steps: true, progress: true } }),
    db.habit.findMany({ where: inWs, include: { entries: true } }),
    db.script.findMany({ where: inWs }),
    db.attachment.findMany({ where: inWs, select: { id: true, workspaceId: true, entityType: true, entityId: true, name: true, url: true, mimeType: true, sizeBytes: true, createdAt: true } }),
  ]);

  const [reviews, routineItems, routineRecurrences, routineCategories, dayPlans] = await Promise.all([
    db.review.findMany({ where: { userId } }),
    db.routineItem.findMany({ where: { userId }, orderBy: { date: "asc" } }),
    db.routineRecurrence.findMany({ where: { userId } }),
    db.routineCategory.findMany({ where: { userId }, orderBy: { position: "asc" } }),
    db.dayPlan.findMany({ where: { userId }, orderBy: { date: "asc" } }),
  ]);

  return {
    format: "gabi-os-export",
    version: EXPORT_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    user,
    workspaces,
    data: {
      projects, taskStatuses, tasks, labels, events, noteFolders, notes, goals, habits, scripts,
      attachments, reviews, routineItems, routineRecurrences, routineCategories, dayPlans,
    },
  };
}
