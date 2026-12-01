"use client";
import { useEffect } from "react";

/**
 * Registers the small service worker that makes "Add to home screen" give a full-screen app,
 * and keeps the server awake while a screen is open: every three minutes, and at once when the
 * tablet wakes up, so the server is ready before the first tap.
 */
export function Pwa() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const ping = () => { if (document.visibilityState === "visible") fetch("/api/ping", { cache: "no-store" }).catch(() => {}); };
    const id = setInterval(ping, 180000);
    document.addEventListener("visibilitychange", ping);
    window.addEventListener("online", ping);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", ping); window.removeEventListener("online", ping); };
  }, []);
  return null;
}
