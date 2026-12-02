import { requireUser } from "@/server/auth/current";
import { ensureOccurrences, getDayPlan, listRoutineDay } from "@/server/routine";
import { todayYmd, formatYmdBR as br } from "@/lib/dates";
import { daySummary, durationLabel, longDate, STATUS_LABEL } from "@/lib/routine";
import { PRIORITY_LABEL } from "@/components/priority";
import { PrintToolbar } from "@/app/(print)/print-toolbar";

export const metadata = { title: "Rotina do dia" };

export default async function RoutinePrintPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = todayYmd(user.timezone);
  const date = sp.dia && /^\d{4}-\d{2}-\d{2}$/.test(sp.dia) ? sp.dia : today;
  await ensureOccurrences(user.id, [[date, date]], today);
  const [items, plan] = await Promise.all([listRoutineDay(user.id, date), getDayPlan(user.id, date)]);
  const summary = daySummary(items);
  const priorities = plan?.priorities.filter(Boolean) ?? [];

  return (
    <>
      <PrintToolbar
        label="Rotina do dia"
        fileTitle={`Rotina - ${br(date).replaceAll("/", "-")}`}
        backHref={`/rotina?dia=${date}`}
        autoPrint={sp.auto !== "0" && items.length > 0}
      />
      <main className="pr-sheet" data-testid="print-routine">
        <header className="pr-doc-head">
          <h1 style={{ textTransform: "capitalize" }}>{longDate(date)}</h1>
          <p>Rotina do dia</p>
        </header>
        {priorities.length > 0 && (
          <section>
            <h3>Prioridades do dia</h3>
            <ol>{priorities.map((p, k) => <li key={k}>{p}</li>)}</ol>
          </section>
        )}
        {items.length === 0 ? (
          <p className="pr-empty">Nenhuma atividade na rotina deste dia.</p>
        ) : (
          <>
            {summary.done > 0 && <p className="pr-progress">{summary.done} de {summary.total} concluídos</p>}
            <table className="pr-table">
              <thead>
                <tr>
                  <th className="pr-check" aria-label="Feito" />
                  <th>Horário</th>
                  <th>Atividade</th>
                  <th>Categoria / ambiente</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const dur = durationLabel(i.startTime, i.endTime);
                  const done = i.status === "DONE";
                  return (
                    <tr key={i.id} data-item={i.title}>
                      <td className="pr-check"><span className="pr-box">{done ? "✓" : i.status === "SKIPPED" ? "–" : ""}</span></td>
                      <td className="pr-time">
                        {i.startTime ? `${i.startTime}${i.endTime ? `–${i.endTime}` : ""}` : "—"}
                        {dur && <small>{dur}</small>}
                      </td>
                      <td>
                        <span className={done ? "pr-done" : undefined}>{i.title}</span>
                        {(i.status === "IN_PROGRESS" || i.status === "SKIPPED" || i.priority === "HIGH" || i.priority === "URGENT") && (
                          <small>
                            {" "}
                            ({[i.status === "IN_PROGRESS" || i.status === "SKIPPED" ? STATUS_LABEL[i.status] : null, i.priority === "HIGH" || i.priority === "URGENT" ? `prioridade ${PRIORITY_LABEL[i.priority].toLowerCase()}` : null].filter(Boolean).join(", ")})
                          </small>
                        )}
                        {i.notes && <span className="pr-notes">{i.notes}</span>}
                      </td>
                      <td>
                        {i.category && (
                          <span className="pr-ws">
                            <span className="pr-dot" style={{ background: i.category.color }} />
                            {i.category.name}
                          </span>
                        )}
                        {i.workspace && (
                          <span className="pr-ws">
                            <span className="pr-dot" style={{ background: i.workspace.color }} />
                            {i.workspace.name}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
        <div className="pr-lines" aria-hidden>
          <h3>Anotações</h3>
          <div />
          <div />
          <div />
          <div />
        </div>
      </main>
    </>
  );
}
