"use client";
import { useEffect } from "react";
import { useT } from "@/components/i18n";

/** Shown instead of a blank "server error": says what to do, and reloads by itself once after a new version is put online. */
export default function AppError({ error }: { error: Error & { digest?: string } }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
    // After an update the open page may call code that no longer exists; one automatic reload fixes it.
    try {
      const last = Number(sessionStorage.getItem("vdm_reloaded") ?? 0);
      if (Date.now() - last > 30000) { sessionStorage.setItem("vdm_reloaded", String(Date.now())); window.location.reload(); }
    } catch { /* no storage: the button below does the same */ }
  }, [error]);
  return (
    <div className="card mx-auto mt-10 max-w-md p-6 text-center">
      <h1 className="h1">{t("Something went wrong.")}</h1>
      <p className="mt-2 text-muted">{t("Nothing was lost. Reload the page and try again.")}</p>
      <button className="btn btn-primary mt-4" onClick={() => window.location.reload()}>{t("Reload")}</button>
    </div>
  );
}
