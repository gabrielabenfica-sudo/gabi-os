"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen, Briefcase, Circle, Coffee, Dumbbell, GraduationCap, HeartPulse, Home, Music, Rocket, Sparkles, Sprout, Star, Sun, User, Users, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, type RoutineStatusKey } from "@/lib/routine";
import type { CategoryView, RecurrenceView, RoutineItemView } from "@/server/routine";

export type Ws = { id: string; name: string; color: string };
export type Result<T = unknown> = { ok: true; data: T; message?: string } | { ok: false; error: string };

/** Dados de apoio usados em vários diálogos da rotina. */
export type Support = {
  workspaces: Ws[];
  categories: CategoryView[];
  recurrences: RecurrenceView[];
  tasks: { id: string; title: string }[];
  projects: string[];
};

export type { CategoryView, RecurrenceView, RoutineItemView };

export const CATEGORY_ICON_COMPONENTS: Record<string, LucideIcon> = {
  Circle, User, Briefcase, Rocket, GraduationCap, BookOpen, Sparkles, HeartPulse, Sprout, Dumbbell, Home, Coffee, Star, Sun, Users, Music,
};

export function CategoryChip({ category, className }: { category: Pick<CategoryView, "name" | "color" | "icon"> | null | undefined; className?: string }) {
  if (!category) return null;
  const Icon = CATEGORY_ICON_COMPONENTS[category.icon] ?? Circle;
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", className)}
      style={{ background: `${category.color}1f`, color: category.color }}
    >
      <Icon className="size-3" /> {category.name}
    </span>
  );
}

const STATUS_VARIANT: Record<RoutineStatusKey, "default" | "info" | "success" | "warning"> = { PENDING: "default", IN_PROGRESS: "info", DONE: "success", SKIPPED: "warning" };
export function StatusBadge({ status }: { status: RoutineStatusKey }) {
  return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABEL[status]}</Badge>;
}

/** Executa uma ação do servidor mostrando o aviso e atualizando a tela. */
export function useRun() {
  const router = useRouter();
  return React.useCallback(
    async <T,>(p: Promise<Result<T>>): Promise<Result<T>> => {
      const r = await p;
      if (!r.ok) toast.error(r.error);
      else {
        if (r.message) toast.success(r.message);
        router.refresh();
      }
      return r;
    },
    [router],
  );
}

/** Seletor de dias da semana (segunda primeiro). */
export function WeekdayPicker({ value, onChange, label = "Dias da semana" }: { value: number[]; onChange: (d: number[]) => void; label?: string }) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const names = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  const short = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
        {order.map((d) => {
          const on = value.includes(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={names[d]}
              onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d])}
              className={cn(
                "h-8 min-w-11 rounded-md border px-2 text-xs font-medium",
                on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-accent",
              )}
            >
              {short[d]}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2 text-xs">
        <button type="button" className="text-primary hover:underline" onClick={() => onChange([1, 2, 3, 4, 5])}>Seg a Sex</button>
        <button type="button" className="text-primary hover:underline" onClick={() => onChange([0, 1, 2, 3, 4, 5, 6])}>Todos</button>
      </div>
    </div>
  );
}
