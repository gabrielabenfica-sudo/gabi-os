import { requireUser } from "@/server/auth/current";
import { scriptsForExport } from "@/server/scripts";
import { SCRIPT_STATUS_LABEL, scriptFormatLabel } from "@/lib/scripts";
import { formatYmdBR as br, todayYmd } from "@/lib/dates";
import { PrintToolbar } from "@/app/(print)/print-toolbar";

export const metadata = { title: "Roteiros" };

export default async function ScriptsPrintPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const tz = user.timezone;
  const ids = (sp.ids ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const items = await scriptsForExport(user.id, ids);
  const today = todayYmd(tz);
  const fileTitle = items.length === 1 ? `Roteiro - ${items[0]!.title}` : `Roteiros - ${br(today).replaceAll("/", "-")}`;

  return (
    <>
      <PrintToolbar
        label={`${items.length} ${items.length === 1 ? "roteiro" : "roteiros"}`}
        fileTitle={fileTitle}
        backHref="/roteiros"
        autoPrint={sp.auto !== "0" && items.length > 0}
        breaksToggle={items.length > 1}
      />
      <main className="pr-sheet" data-testid="print-scripts">
        <header className="pr-doc-head">
          <h1>{items.length === 1 ? "Roteiro" : "Roteiros"}</h1>
          <p>
            {items.length} {items.length === 1 ? "vídeo" : "vídeos"}
            <br />
            Exportado em {br(today)}
          </p>
        </header>

        {items.length === 0 && <p className="pr-empty">Nenhum roteiro encontrado. Volte e selecione os roteiros que quer exportar.</p>}

        {items.map((c, i) => {
          const sections: { title: string; text: string | null; className?: string; long?: boolean }[] = [
            { title: "Gancho", text: c.hook, className: "pr-hook" },
            { title: "Roteiro", text: c.body, className: "pr-script", long: true },
          ];
          return (
            <article key={c.id} className="pr-item" data-script={c.title}>
              <h2>
                {items.length > 1 && <span className="pr-index">{i + 1}.</span>}
                {c.title}
              </h2>
              <p className="pr-meta">
                <span>{c.workspace.name}</span>
                <span>{scriptFormatLabel(c.format)}</span>
                <span>{SCRIPT_STATUS_LABEL[c.status]}</span>
                {c.postDate && <span>{c.status === "POSTED" ? "Postado" : "Postagem"}: {br(c.postDate)}</span>}
              </p>
              {sections.map((s) => {
                const text = s.text?.trim();
                return text ? (
                  <section key={s.title} className={`pr-section${s.long ? " pr-long" : ""}`}>
                    <h3>{s.title}</h3>
                    <p className={`pr-text ${s.className ?? ""}`}>{text}</p>
                  </section>
                ) : null;
              })}
              {!c.body?.trim() && (
                <section className="pr-section">
                  <h3>Roteiro</h3>
                  <p className="pr-text pr-muted">Roteiro ainda não escrito.</p>
                </section>
              )}
            </article>
          );
        })}
      </main>
    </>
  );
}
