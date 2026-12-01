"use client";
import { useEffect } from "react";

/** Registers the small service worker that makes "Add to home screen" give a full-screen app. */
export function Pwa() {
  useEffect(() => { if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); }, []);
  return null;
}
