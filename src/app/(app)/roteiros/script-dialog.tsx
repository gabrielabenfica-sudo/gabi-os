"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form-controls";
import { useConfirm } from "@/components/ui/confirm";
import { SCRIPT_FORMATS, SCRIPT_STATUSES, type ScriptFormatKey, type ScriptStatusKey } from "@/lib/scripts";
import type { ScriptView } from "@/server/scripts";
import { createScriptAction, deleteScriptAction, updateScriptAction } from "./actions";

export type ScriptWs = { id: string; name: string; color: string };

/** Criar/editar um roteiro de vídeo e o dia da postagem. */
export function ScriptDialog({
  script,
  defaultDate,
  defaultWorkspaceId,
  workspaces,
  onClose,
  onSaved,
}: {
  script: ScriptView | null;
  defaultDate?: string | null;
  defaultWorkspaceId: string;
  workspaces: ScriptWs[];
  onClose: () => void;
  onSaved?: () => void;
}) {
  const confirm = useConfirm();
  const [v, setV] = React.useState({
    title: script?.title ?? "",
    hook: script?.hook ?? "",
    body: script?.body ?? "",
    postDate: script?.postDate ?? defaultDate ?? "",
    status: (script?.status ?? "IDEA") as ScriptStatusKey,
    format: (script?.format ?? "REELS") as ScriptFormatKey,
    workspaceId: script?.workspace.id ?? defaultWorkspaceId,
  });
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((s) => ({ ...s, [k]: val }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!v.title.trim()) return setError("Dê um nome para o roteiro.");
    setBusy(true);
    setError(null);
    const input = { ...v, title: v.title.trim(), postDate: v.postDate || null };
    const r = script ? await updateScriptAction(script.id, input) : await createScriptAction(input);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    toast.success(r.message);
    onSaved?.();
    onClose();
  };

  const remove = async () => {
    if (!script) return;
    if (!(await confirm({ title: "Excluir roteiro?", description: `“${script.title}” sai da lista e da agenda de postagens.`, danger: true, confirmLabel: "Excluir" }))) return;
    const r = await deleteScriptAction(script.id);
    if (!r.ok) return toast.error(r.error);
    toast.success(r.message);
    onSaved?.();
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{script ? "Editar roteiro" : "Novo roteiro"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-3">
          <Field label="Título do vídeo" htmlFor="r-titulo">
            <Input id="r-titulo" autoFocus value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="Ex.: 3 erros que travam sua rotina" maxLength={200} />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Dia da postagem" htmlFor="r-dia" hint="Com o dia marcado, ele já aparece na agenda de postagens.">
              <Input id="r-dia" type="date" value={v.postDate} onChange={(e) => set("postDate", e.target.value)} />
            </Field>
            <Field label="Ambiente" htmlFor="r-ambiente">
              <Select id="r-ambiente" value={v.workspaceId} onChange={(e) => set("workspaceId", e.target.value)}>
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Status" htmlFor="r-status">
              <Select id="r-status" value={v.status} onChange={(e) => set("status", e.target.value as ScriptStatusKey)}>
                {SCRIPT_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Formato" htmlFor="r-formato">
              <Select id="r-formato" value={v.format} onChange={(e) => set("format", e.target.value as ScriptFormatKey)}>
                {SCRIPT_FORMATS.map((f) => (
                  <option key={f.value} value={f.value}>{f.label}</option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Gancho" htmlFor="r-gancho">
            <Input id="r-gancho" value={v.hook} onChange={(e) => set("hook", e.target.value)} placeholder="A primeira frase que segura quem está assistindo" maxLength={500} />
          </Field>

          <Field label="Roteiro" htmlFor="r-roteiro">
            <Textarea id="r-roteiro" rows={8} value={v.body} onChange={(e) => set("body", e.target.value)} placeholder="Escreva o roteiro: gancho, desenvolvimento e chamada para ação." />
          </Field>

          {error && <p className="rounded-md bg-danger/10 p-2 text-sm text-danger" role="alert">{error}</p>}

          <DialogFooter className="gap-2">
            {script && (
              <Button type="button" variant="ghost" className="mr-auto text-danger" onClick={remove}>
                Excluir
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
