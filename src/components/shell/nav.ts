import {
  CalendarDays,
  Clapperboard,
  Flag,
  LayoutDashboard,
  ListChecks,
  NotebookPen,
  NotebookTabs,
  Settings,
  Sun,
  Target,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Palavras extras para a busca da paleta de comandos */
  keywords?: string[];
  shortcut?: string;
};

export type NavSection = { title?: string; items: NavItem[] };

/**
 * Navegação principal. Só entram aqui módulos já implementados —
 * nenhum item leva a uma tela vazia ou sem função.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard, keywords: ["início", "home", "resumo"], shortcut: "G D" }],
  },
  {
    title: "Dia a dia",
    items: [
      { href: "/rotina", label: "Rotina", icon: Sun, keywords: ["rotina", "dia", "planejamento", "horários", "hábitos", "semana", "mês", "indicadores"], shortcut: "G H" },
      { href: "/agenda", label: "Agenda", icon: CalendarDays, keywords: ["calendário", "compromissos", "eventos", "reunião", "google"], shortcut: "G A" },
      { href: "/tarefas", label: "Tarefas", icon: ListChecks, keywords: ["kanban", "demandas", "quadro"], shortcut: "G T" },
      { href: "/roteiros", label: "Roteiros", icon: Clapperboard, keywords: ["vídeos", "reels", "gancho", "postagens", "conteúdo", "pdf"], shortcut: "G R" },
      { href: "/anotacoes", label: "Anotações", icon: NotebookPen, keywords: ["notas", "cadernos", "texto"], shortcut: "G N" },
    ],
  },
  {
    title: "Vida",
    items: [
      { href: "/metas", label: "Metas", icon: Target, keywords: ["resultados", "progresso", "okr"], shortcut: "G O" },
      { href: "/objetivos", label: "Objetivos", icon: Flag, keywords: ["sonhos", "longo prazo", "pessoal", "propósito", "áreas da vida"] },
      { href: "/revisoes", label: "Revisões", icon: NotebookTabs, keywords: ["semanal", "mensal", "reflexão", "retrospectiva"] },
    ],
  },
];

/** Telas do sistema: fora do menu lateral (ficam no menu da conta), mas na busca e nos atalhos. */
export const SYSTEM_SECTION: NavSection = {
  title: "Sistema",
  items: [
    { href: "/configuracoes", label: "Configurações", icon: Settings, keywords: ["perfil", "senha", "ambientes", "exportar", "tema", "equipe", "integrações", "google"], shortcut: "G C" },
  ],
};

export const ALL_NAV_ITEMS = [...NAV_SECTIONS, SYSTEM_SECTION].flatMap((s) => s.items);

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
