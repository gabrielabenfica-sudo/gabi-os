"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Clapperboard, FileDown, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox, EmptyState, PageHeader, WsDot } from "@/components/ui/misc";
import { formatYmdBR } from "@/lib/dates";
import { SCRIPT_STATUS_COLOR, SCRIPT_STATUS_LABEL, scriptFormatLabel } from "@/lib/scripts";
import type { ScriptView } from "@/server/scripts";
import { ScriptDialog, type ScriptWs } from "./script-dialog";

export function StatusPill({ status }: { status: ScriptView["status"] }) {
  const color = SCRIPT_STATUS_COLOR[status];
  return (
    <span className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ color, backgroundColor: `${color}1f` }}>
      {SCRIPT_STATUS_LABEL[status]}
    </span>
  );
}

export function ScriptsClient({
  scripts,
  workspaces,
  defaultWorkspaceId,
  openId,
  openNew,
}: {
  scripts: ScriptView[];
  workspaces: ScriptWs[];
  defaultWorkspaceId: string;
  openId: string | null;
  openNew: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [editing, setEditing] = React.useState<ScriptView | "new" | null>(() => (openNew ? "new" : scripts.find((s) => s.id === openId) ?? null));
  const [selecting, setSelecting] = React.useState(false);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [exporting, setExporting] = React.useState(false);

  // Limpa ?novo=1 e ?r= da URL depois de abrir
  React.useEffect(() => {
    if (openNew || openId) router.replace(pathname, { scroll: false });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="grid gap-5">
      <PageHeader
        title="Roteiros"
        description="Escreva o roteiro do vídeo e marque o dia da postagem: ele cai direto na agenda de postagens."
        actions={
          <>
            {scripts.length > 0 &&
              (selecting ? (
                <>
                  <Button size="sm" variant="outline" disabled={!selected.length} onClick={() => setExporting(true)}>
                    <FileDown /> Exportar PDF ({selected.length})
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { setSelecting(false); setSelected([]); }} aria-label="Cancelar seleção">
                    <X />
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setSelecting(true)}>
                  <FileDown /> Exportar PDF
                </Button>
              ))}
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus /> Novo roteiro
            </Button>
          </>
        }
      />

      {selecting && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>Marque os roteiros que vão para o PDF.</span>
          <button type="button" className="text-primary hover:underline" onClick={() => setSelected(scripts.map((s) => s.id))}>Marcar todos</button>
          {selected.length > 0 && <button type="button" className="text-primary hover:underline" onClick={() => setSelected([])}>Desmarcar</button>}
        </div>
      )}

      {scripts.length === 0 ? (
        <EmptyState
          icon={Clapperboard}
          title="Nenhum roteiro ainda"
          description="Crie o primeiro roteiro e escolha o dia em que o vídeo vai ao ar."
          action={<Button size="sm" variant="outline" onClick={() => setEditing("new")}><Plus /> Criar roteiro</Button>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2" data-testid="scripts-list">
          {scripts.map((r) => (
            <Card
              key={r.id}
              role="button"
              tabIndex={0}
              data-script={r.title}
              className="grid cursor-pointer gap-2 p-4 hover:border-ring/60"
              onClick={() => (selecting ? toggle(r.id) : setEditing(r))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  if (selecting) toggle(r.id);
                  else setEditing(r);
                }
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  {selecting && (
                    <Checkbox
                      aria-label={`Selecionar ${r.title}`}
                      checked={selected.includes(r.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggle(r.id)}
                      className="mt-0.5"
                    />
                  )}
                  <h3 className="text-sm font-semibold">{r.title}</h3>
                </div>
                <StatusPill status={r.status} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1"><WsDot color={r.workspace.color} /> {r.workspace.name}</span>
                <span>· {r.postDate ? `Postagem em ${formatYmdBR(r.postDate)}` : "Sem dia marcado"}</span>
                <span>· {scriptFormatLabel(r.format)}</span>
              </div>
              {r.hook && <p className="text-sm text-muted-foreground">{r.hook}</p>}
              {r.body && <p className="line-clamp-3 whitespace-pre-line text-xs text-muted-foreground">{r.body}</p>}
            </Card>
          ))}
        </div>
      )}

      {editing && (
        <ScriptDialog
          script={editing === "new" ? null : editing}
          defaultWorkspaceId={defaultWorkspaceId}
          workspaces={workspaces}
          onClose={() => setEditing(null)}
        />
      )}

      {exporting && (
        <ExportDialog
          scripts={selected.map((id) => scripts.find((s) => s.id === id)).filter((s): s is ScriptView => !!s)}
          onClose={() => setExporting(false)}
        />
      )}
    </div>
  );
}

/** Ordem dos roteiros no PDF (vale só para o arquivo; nada muda no banco). */
function ExportDialog({ scripts, onClose }: { scripts: ScriptView[]; onClose: () => void }) {
  const [order, setOrder] = React.useState(scripts.map((s) => s.id));
  const list = order.map((id) => scripts.find((s) => s.id === id)!).filter(Boolean);
  const move = (from: number, to: number) =>
    setOrder((o) => {
      if (to < 0 || to >= o.length) return o;
      const n = [...o];
      const [x] = n.splice(from, 1);
      n.splice(to, 0, x!);
      return n;
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Exportar PDF</DialogTitle>
          <DialogDescription>
            {list.length} {list.length === 1 ? "roteiro selecionado" : "roteiros selecionados"} em um único arquivo A4. Na tela seguinte, escolha “Salvar como PDF”.
          </DialogDescription>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">Ordem no PDF — use as setas. Vale só para este arquivo.</p>
        <ol className="grid max-h-72 gap-1 overflow-y-auto pr-1">
          {list.map((c, k) => (
            <li key={c.id} className="flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-sm">
              <span className="w-5 text-xs tabular text-muted-foreground">{k + 1}.</span>
              <span className="flex-1 truncate" data-testid="ordem-item">{c.title}</span>
              <span className="hidden text-[10px] text-muted-foreground sm:inline">{scriptFormatLabel(c.format)}</span>
              <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`Subir ${c.title}`} disabled={k === 0} onClick={() => move(k, k - 1)}>
                <ArrowUp className="size-3.5" />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`Descer ${c.title}`} disabled={k === list.length - 1} onClick={() => move(k, k + 1)}>
                <ArrowDown className="size-3.5" />
              </Button>
            </li>
          ))}
        </ol>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button asChild>
            <a href={`/imprimir/roteiros?ids=${order.join(",")}`} target="_blank" rel="noopener" onClick={onClose} data-testid="export-scripts">
              <FileDown /> Gerar PDF
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
