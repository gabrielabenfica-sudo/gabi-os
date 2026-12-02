import { redirect } from "next/navigation";

/** Hábitos agora é uma aba da Rotina (como no Base44). Mantém os links antigos funcionando. */
export default async function HabitsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = new URLSearchParams({ aba: "habitos" });
  for (const k of ["novo", "periodo", "arquivados"]) {
    const v = sp[k];
    if (v) next.set(k, v);
  }
  redirect(`/rotina?${next.toString()}`);
}
