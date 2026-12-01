/** Rótulos e cores dos roteiros (usados no servidor e nas telas). */

export const SCRIPT_STATUSES = [
  { value: "IDEA", label: "Ideia", color: "#8a9aa9" },
  { value: "WRITTEN", label: "Roteiro pronto", color: "#3069a8" },
  { value: "RECORDED", label: "Gravado", color: "#8a5cb8" },
  { value: "POSTED", label: "Postado", color: "#2f8f5b" },
] as const;
export type ScriptStatusKey = (typeof SCRIPT_STATUSES)[number]["value"];

export const SCRIPT_STATUS_LABEL: Record<ScriptStatusKey, string> = Object.fromEntries(SCRIPT_STATUSES.map((s) => [s.value, s.label])) as Record<ScriptStatusKey, string>;
export const SCRIPT_STATUS_COLOR: Record<ScriptStatusKey, string> = Object.fromEntries(SCRIPT_STATUSES.map((s) => [s.value, s.color])) as Record<ScriptStatusKey, string>;

export const SCRIPT_FORMATS = [
  { value: "REELS", label: "Reels" },
  { value: "CAROUSEL", label: "Carrossel" },
  { value: "STORIES", label: "Stories" },
  { value: "POST", label: "Post estático" },
  { value: "YOUTUBE", label: "Vídeo longo" },
  { value: "OTHER", label: "Outro" },
] as const;
export type ScriptFormatKey = (typeof SCRIPT_FORMATS)[number]["value"];

export const scriptFormatLabel = (v: string | null | undefined) => SCRIPT_FORMATS.find((f) => f.value === v)?.label ?? "Outro";
