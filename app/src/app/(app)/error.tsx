"use client";

import { useEffect, useState } from "react";

// Cette page s'affiche quand le reste a échoué : ses textes ne dépendent d'aucun chargement.
const TEXT = {
  fr: { title: "Un problème est survenu", text: "L'action n'a peut-être pas été enregistrée. Rechargez la page pour voir l'état réel, puis recommencez si besoin.", reload: "Recharger la page", home: "Retour aux sites" },
  en: { title: "Something went wrong", text: "The action may not have been saved. Reload the page to see the actual state, then try again if needed.", reload: "Reload the page", home: "Back to sites" },
  ar: { title: "حدث خلل", text: "ربما لم يُحفظ الإجراء. أعد تحميل الصفحة لرؤية الوضع الحالي ثم أعد المحاولة عند الحاجة.", reload: "إعادة تحميل الصفحة", home: "العودة إلى المواقع" },
} as const;

/** Erreur inattendue : un message clair et un moyen de repartir, au lieu de l'écran d'erreur brut. */
export default function Error({ error }: { error: Error & { digest?: string } }) {
  const [lang, setLang] = useState<keyof typeof TEXT>("fr");
  const t = (k: keyof (typeof TEXT)["fr"]) => TEXT[lang][k];
  useEffect(() => {
    const l = document.documentElement.lang;
    if (l === "ar" || l === "en") setLang(l);
    console.error(error);
    document.querySelectorAll("form[data-busy]").forEach((f) => f.removeAttribute("data-busy"));
    document.documentElement.removeAttribute("data-working");
  }, [error]);
  return (
    <div className="card mx-auto mt-6 max-w-md p-6 text-center">
      <div className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-warn-soft text-xl font-bold text-warn">!</div>
      <h1 className="text-lg font-bold">{t("title")}</h1>
      <p className="mt-1.5 text-sm text-muted">{t("text")}</p>
      <div className="mt-4 flex flex-col gap-2">
        {/* Rechargement complet : récupère aussi la dernière version de l'application après une mise à jour. */}
        <button className="btn btn-primary" onClick={() => window.location.reload()}>{t("reload")}</button>
        <button className="btn" onClick={() => window.location.assign("/")}>{t("home")}</button>
      </div>
      {error.digest && <p className="num mt-3 text-xs text-muted">Réf. {error.digest}</p>}
    </div>
  );
}
