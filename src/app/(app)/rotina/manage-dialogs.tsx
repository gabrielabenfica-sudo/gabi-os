"use client";

import * as React from "react";
import { Pencil, Plus, Repeat, Tags, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/form-controls";
import { EmptyState, WsDot } from "@/components/ui/misc";
import { useConfirm } from "@/components/ui/confirm";
import { formatYmdBR } from "@/lib/dates";
import { CATEGORY_ICONS, describeFrequency } from "@/lib/routine";
import { ActivityDialog } from "./activity-dialog";
import { CategoryChip, useRun, type CategoryView, type RecurrenceView, type Support } from "./shared";
import {
  createCategoryAction, createSuggestedCategoriesAction, deleteCategoryAction, endRecurrenceAction, reactivateRecurrenceAction, updateCategoryAction,
} from "./actions";

/** Atividades recorrentes. Mudanças valem para os próximos dias; o histórico fica. */
export function RecurrencesDialog({ support, today, onClose }: { support: Support; today: string; onClose: () => void }) {
  const run = useRun();
  const confirm = useConfirm();
  const [form, setForm] = React.useState<RecurrenceView | "new" | null>(null);
  const active = support.recurrences.filter((r) => r.active);
  const ended = support.recurrences.filter((r) => !r.active);

  if (form) {
    return <ActivityDialog mode={{ kind: "recurrence", recurrence: form === "new" ? null : form, today }} support={support} onClose={() => setForm(null)} />;
  }

  const end = async (r: RecurrenceView, remove: boolean) => {
    const ok = await confirm({
      title: remove ? `Excluir “${r.title}”?` : `Encerrar “${r.title}”?`,
      description: "As próximas ocorrências pendentes são removidas. Hoje e os dias anteriores ficam no histórico.",
      confirmLabel: remove ? "Excluir" : "Encerrar",
      danger: true,
    });
    if (ok) await run(endRecurrenceAction(r.id, remove));
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Atividades recorrentes</DialogTitle>
          <DialogDescription>
            Cada dia ganha a própria ocorrência. Editar aqui muda só os próximos dias ainda pendentes; o que já passou fica no histórico.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setForm("new")}><Plus /> Nova recorrência</Button>
        </div>
        {!active.length ? (
          <EmptyState icon={Repeat} title="Nenhuma atividade recorrente" description="Ex.: 06:30 Leitura, todos os dias. Nada é cadastrado automaticamente." />
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border" data-testid="recurrence-list">
            {active.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 p-3 text-sm" data-recurrence={r.title}>
                <span className="w-24 shrink-0 tabular text-muted-foreground">{r.startTime ? `${r.startTime}${r.endTime ? `–${r.endTime}` : ""}` : "Sem horário"}</span>
                <div className="min-w-40 flex-1">
                  <div className="font-medium">{r.title}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <Badge variant="outline">{describeFrequency(r)}</Badge>
                    <CategoryChip category={r.category} />
                    {r.workspace && <span className="flex items-center gap-1"><WsDot color={r.workspace.color} className="size-2" /> {r.workspace.name}</span>}
                    {r.endDate && <span>até {formatYmdBR(r.endDate)}</span>}
                  </div>
                </div>
                <Button variant="outline" size="sm" aria-label={`Editar recorrência ${r.title}`} onClick={() => setForm(r)}><Pencil /> Editar</Button>
                <Button variant="ghost" size="sm" className="text-danger" aria-label={`Encerrar recorrência ${r.title}`} onClick={() => end(r, false)}>Encerrar</Button>
              </li>
            ))}
          </ul>
        )}
        {ended.length > 0 && (
          <div className="grid gap-1">
            <h3 className="text-xs font-medium text-muted-foreground">Encerradas</h3>
            <ul className="grid gap-1 text-sm">
              {ended.map((r) => (
                <li key={r.id} className="flex items-center gap-2">
                  <span className="flex-1 truncate text-muted-foreground">{r.title} · {describeFrequency(r)}{r.endDate ? ` · até ${formatYmdBR(r.endDate)}` : ""}</span>
                  <Button variant="ghost" size="sm" onClick={() => void run(reactivateRecurrenceAction(r.id))}>Reativar</Button>
                  <Button variant="ghost" size="icon" className="size-8" aria-label={`Excluir recorrência ${r.title}`} onClick={() => end(r, true)}><Trash2 /></Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Categorias da rotina: cor e ícone próprios. */
export function CategoriesDialog({ categories, onClose }: { categories: CategoryView[]; onClose: () => void }) {
  const run = useRun();
  const confirm = useConfirm();
  const [form, setForm] = React.useState<CategoryView | "new" | null>(null);

  if (form) return <CategoryForm category={form === "new" ? null : form} position={categories.length} onClose={() => setForm(null)} />;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Categorias da rotina</DialogTitle>
          <DialogDescription>Cores e ícones próprios. Excluir uma categoria não apaga as atividades; elas ficam sem categoria.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => void run(createSuggestedCategoriesAction())}>Criar sugeridas</Button>
          <Button size="sm" onClick={() => setForm("new")}><Plus /> Nova categoria</Button>
        </div>
        {!categories.length ? (
          <EmptyState
            icon={Tags}
            title="Nenhuma categoria"
            description="Crie as suas ou comece pelas sugestões: Pessoal, Trabalho, TURBO, Mentoria ROOT, Estudos, Espiritualidade, Saúde e bem-estar, Desenvolvimento pessoal."
          />
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border" data-testid="category-list">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center gap-2 p-2.5" data-category={c.name}>
                <CategoryChip category={c} className="text-xs" />
                <span className="ml-auto text-xs text-muted-foreground tabular">Ordem {c.position}</span>
                <Button variant="ghost" size="icon" className="size-8" aria-label={`Editar categoria ${c.name}`} onClick={() => setForm(c)}><Pencil /></Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={`Excluir categoria ${c.name}`}
                  onClick={async () => {
                    if (await confirm({ title: `Excluir “${c.name}”?`, description: "As atividades ficam sem categoria.", danger: true, confirmLabel: "Excluir" })) await run(deleteCategoryAction(c.id));
                  }}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CategoryForm({ category, position, onClose }: { category: CategoryView | null; position: number; onClose: () => void }) {
  const run = useRun();
  const [v, setV] = React.useState({ name: category?.name ?? "", color: category?.color ?? "#A66F7C", icon: category?.icon ?? "Circle", position: String(category?.position ?? position) });
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>{category ? "Editar categoria" : "Nova categoria"}</DialogTitle></DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const input = { name: v.name, color: v.color, icon: v.icon, position: Number(v.position) || 0 };
            const r = await run(category ? updateCategoryAction(category.id, input) : createCategoryAction(input));
            setBusy(false);
            if (r.ok) onClose();
          }}
        >
          <Field label="Nome" htmlFor="cat-name"><Input id="cat-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={60} required autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cor" htmlFor="cat-color"><Input id="cat-color" type="color" className="p-1" value={v.color} onChange={(e) => setV({ ...v, color: e.target.value })} /></Field>
            <Field label="Ordem" htmlFor="cat-pos"><Input id="cat-pos" type="number" min={0} max={999} value={v.position} onChange={(e) => setV({ ...v, position: e.target.value })} /></Field>
          </div>
          <Field label="Ícone" htmlFor="cat-icon">
            <Select id="cat-icon" value={v.icon} onChange={(e) => setV({ ...v, icon: e.target.value })}>
              {CATEGORY_ICONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </Field>
          <div className="text-sm">Prévia: <CategoryChip category={{ name: v.name || "Categoria", color: v.color, icon: v.icon }} /></div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={busy}>Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
