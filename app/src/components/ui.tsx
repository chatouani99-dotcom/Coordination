import type { Phase, StepStatus } from "@/db/schema";

export function fmtDate(iso: string | null | undefined, short = false): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return short ? `${d}/${m}` : `${d}/${m}/${y}`;
}

export const pct = (n: number) => `${Math.round(n)} %`;

/** Barre d'avancement : validé en plein, repère vertical pour le prévu à date. */
export function ProgressBar({ verified, planned }: { verified: number; planned?: number | null }) {
  const c = (n: number) => Math.max(0, Math.min(100, n));
  return (
    <div className="relative h-2 rounded-full bg-line" role="img" aria-label={pct(verified)}>
      <div className="absolute inset-y-0 start-0 rounded-full bg-brand" style={{ width: `${c(verified)}%` }} />
      {planned != null && <div className="absolute -inset-y-0.5 w-0.5 bg-ink" style={{ insetInlineStart: `calc(${c(planned)}% - 1px)` }} />}
    </div>
  );
}

const PHASE_TONE: Record<Phase, string> = {
  lancement: "bg-sunk text-muted", etudes: "bg-info-soft text-info", travaux: "bg-brand-soft text-brand",
  pre_reception: "bg-warn-soft text-warn", apres_ouverture: "bg-ok-soft text-ok", cloture: "bg-sunk text-muted",
};
export function PhasePill({ phase, label }: { phase: Phase; label: string }) {
  return <span className={`pill ${PHASE_TONE[phase]}`}>{label}</span>;
}

export const STEP_TONE: Record<StepStatus, string> = {
  a_faire: "bg-sunk text-muted", en_cours: "bg-info-soft text-info", fait: "bg-ok-soft text-ok", bloque: "bg-crit-soft text-crit",
};
export const STEP_DOT: Record<StepStatus, string> = {
  a_faire: "bg-line", en_cours: "bg-info", fait: "bg-ok", bloque: "bg-crit",
};

/** Résumé d'un dossier : étape en cours et nombre d'étapes faites. */
export function dossierSummary(steps: { title: string; status: StepStatus; dueDate: string | null; sort: number }[], on: string) {
  const sorted = [...steps].sort((a, b) => a.sort - b.sort);
  const done = sorted.filter((s) => s.status === "fait").length;
  const current = sorted.find((s) => s.status !== "fait") ?? null;
  const blocked = sorted.some((s) => s.status === "bloque");
  const overdue = sorted.some((s) => s.status !== "fait" && s.dueDate && s.dueDate < on);
  const state: StepStatus = done === sorted.length && sorted.length ? "fait" : blocked ? "bloque" : done || current?.status === "en_cours" ? "en_cours" : "a_faire";
  return { done, total: sorted.length, current, blocked, overdue, state };
}
