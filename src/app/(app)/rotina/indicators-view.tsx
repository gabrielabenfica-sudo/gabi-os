"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import type { RoutineIndicators } from "@/server/routine";

const pct = (v: number | null) => (v == null ? "—" : `${v}%`);

function Stat({ label, value, hint, testId }: { label: string; value: string | number; hint?: string; testId?: string }) {
  return (
    <Card className="grid gap-0.5 p-4" data-testid={testId}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-2xl font-semibold tabular">{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </Card>
  );
}

type Point = RoutineIndicators["weekly"][number];

/** Planejado × executado (um eixo só; o percentual aparece na dica e na tabela). */
function SeriesChart({ title, data }: { title: string; data: Point[] }) {
  return (
    <Card className="grid gap-2 p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="h-60 w-full" role="img" aria-label={`${title}: ${data.map((d) => `${d.label} ${d.done} de ${d.planned}`).join("; ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }} barGap={2}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ fill: "var(--accent)" }}
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--foreground)" }}
              formatter={(v, name) => [v as number, name === "planned" ? "Planejado" : "Executado"]}
              labelFormatter={(l, p) => {
                const d = p?.[0]?.payload as Point | undefined;
                return d ? `${l} · ${pct(d.percent)} concluído` : String(l);
              }}
            />
            <Legend formatter={(v) => <span style={{ color: "var(--foreground)", fontSize: 12 }}>{v === "planned" ? "Planejado" : "Executado"}</span>} />
            <Bar dataKey="planned" fill="var(--brand-soft)" radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="done" fill="var(--brand)" radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">Ver em tabela</summary>
        <table className="mt-1 w-full">
          <thead className="text-left text-muted-foreground">
            <tr><th className="py-1 font-medium">Período</th><th className="text-right font-medium">Planejado</th><th className="text-right font-medium">Executado</th><th className="text-right font-medium">%</th></tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.from} className="border-t border-border tabular">
                <td className="py-1">{d.label}</td><td className="text-right">{d.planned}</td><td className="text-right">{d.done}</td><td className="text-right">{pct(d.percent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Card>
  );
}

/** Indicadores de execução calculados só com as atividades e hábitos registrados. */
export function IndicatorsView({ data }: { data: RoutineIndicators }) {
  if (!data.hasData) return <EmptyState icon={BarChart3} title="Ainda sem dados" description="Os indicadores aparecem conforme você registra e conclui atividades e hábitos." />;
  return (
    <div className="grid gap-4" data-testid="indicators-view">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Concluído hoje" value={pct(data.today.percent)} hint={`${data.today.done} de ${data.today.planned}`} testId="ind-today" />
        <Stat label="Concluído na semana" value={pct(data.week.percent)} hint={`${data.week.done} de ${data.week.planned}`} testId="ind-week" />
        <Stat label="Concluído no mês" value={pct(data.month.percent)} hint={`${data.month.done} de ${data.month.planned} · ${data.month.skipped} ignorada(s)`} testId="ind-month" />
        <Stat label="Atividades realizadas no mês" value={data.month.done} hint={`${data.month.pending} ficaram pendentes`} />
        <Stat label="Consistência dos hábitos (mês)" value={pct(data.habits)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <SeriesChart title="Evolução semanal — planejado × executado" data={data.weekly} />
        <SeriesChart title="Evolução mensal — planejado × executado" data={data.monthly} />
      </div>
      <Card className="grid gap-2 p-4">
        <h3 className="text-sm font-semibold">Por categoria (mês atual)</h3>
        {!data.byCategory.length ? (
          <p className="text-sm text-muted-foreground">Sem atividades neste mês.</p>
        ) : (
          <table className="w-full text-sm" data-testid="ind-categories">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-1 font-medium">Categoria</th><th className="text-right font-medium">Planejado</th><th className="text-right font-medium">Executado</th><th className="text-right font-medium">%</th></tr>
            </thead>
            <tbody>
              {data.byCategory.map((c) => (
                <tr key={c.categoryId ?? "_"} className="border-t border-border">
                  <td className="py-1">
                    <span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: c.color ?? "var(--muted-foreground)" }} />
                    {c.name}
                  </td>
                  <td className="text-right tabular">{c.planned}</td>
                  <td className="text-right tabular">{c.done}</td>
                  <td className="text-right tabular">{c.percent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">
        Planejado = atividades do dia (as transferidas contam só no novo dia). Executado = concluídas. Ignoradas contam como planejadas e não executadas.
      </p>
    </div>
  );
}
