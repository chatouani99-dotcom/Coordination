"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export type FeedbackLabels = Record<"saved" | "created" | "deleted" | "sent" | "error" | "gone" | "working", string>;
const BAD = new Set(["error", "gone"]);
const release = () => {
  document.querySelectorAll("form[data-busy]").forEach((f) => f.removeAttribute("data-busy"));
  document.querySelectorAll("[aria-busy=true]").forEach((b) => b.removeAttribute("aria-busy"));
  document.documentElement.removeAttribute("data-working");
};

/** Libère les boutons dès que la page change d'adresse (cas d'une action qui renvoie ailleurs). */
function OnNavigate() {
  const path = usePathname(), search = useSearchParams().toString();
  useEffect(release, [path, search]);
  return null;
}

/**
 * Retour visuel de toutes les actions de l'application, sans rien changer aux formulaires :
 * - dès l'envoi, le bouton touché tourne et le formulaire se verrouille (un second toucher ne renvoie rien) ;
 * - à la fin, un court message confirme ce qui s'est passé (« Enregistré », « Supprimé »…).
 * `flash` vient du serveur : « genre.identifiant », renouvelé à chaque action.
 */
export function Feedback({ flash, labels }: { flash: string | null; labels: FeedbackLabels }) {
  const [toast, setToast] = useState<{ kind: string; id: string } | null>(null);
  const seen = useRef<string | null>(null);

  useEffect(() => {
    let failsafe: ReturnType<typeof setTimeout>;
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      // Déjà en cours : on ignore ce second envoi.
      if (form.dataset.busy) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (form.hasAttribute("target")) return; // ouvre un autre onglet (PDF) : rien à attendre ici
      // Un simple attribut : il ne change rien aux données envoyées, seulement à l'apparence et aux touchers suivants.
      form.dataset.busy = "1";
      (e.submitter ?? form.querySelector("button:not([type=button])"))?.setAttribute("aria-busy", "true");
      document.documentElement.dataset.working = "1";
      clearTimeout(failsafe);
      failsafe = setTimeout(release, 20000); // réseau perdu : on ne laisse jamais un formulaire bloqué
    };
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("pageshow", release);
    return () => { document.removeEventListener("submit", onSubmit, true); window.removeEventListener("pageshow", release); clearTimeout(failsafe); };
  }, []);

  useEffect(() => {
    if (!flash || seen.current === flash) return;
    seen.current = flash;
    release();
    try { if (sessionStorage.getItem("cpc_flash") === flash) return; sessionStorage.setItem("cpc_flash", flash); } catch { /* stockage indisponible */ }
    document.cookie = "cpc_flash=; path=/; max-age=0";
    const [kind, id] = flash.split(".");
    if (!(kind in labels)) return;
    setToast({ kind, id });
    const t = setTimeout(() => setToast(null), BAD.has(kind) ? 5000 : 2600);
    return () => clearTimeout(t);
  }, [flash, labels]);

  return (
    <>
      <Suspense fallback={null}><OnNavigate /></Suspense>
      <div className="working-bar" aria-hidden />
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4">
        {toast && (
          <div key={toast.id} className={`toast flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white shadow-lg ${BAD.has(toast.kind) ? "bg-crit" : "bg-ink"}`}>
            <span className={`grid size-5 flex-none place-items-center rounded-full text-xs ${BAD.has(toast.kind) ? "bg-white/25" : "bg-ok"}`}>{BAD.has(toast.kind) ? "!" : "✓"}</span>
            {labels[toast.kind as keyof FeedbackLabels]}
          </div>
        )}
      </div>
      <span className="sr-only" data-working-label>{labels.working}</span>
    </>
  );
}
