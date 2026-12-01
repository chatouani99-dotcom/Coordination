"use client";
import { useEffect, useRef, useState } from "react";

const KEY = "vdm_print_mode";
type Mode = "system" | "tablet";

/**
 * Prints the receipt; right after payment it prints by itself, once.
 * Each device remembers how it prints: through the system print dialog (computer),
 * or straight to the receipt printer through the RawBT helper app (Android tablet).
 */
export function PrintButton({ label, auto, raw, labels }: { label: string; auto: boolean; raw: string; labels: { system: string; tablet: string; hint: string } }) {
  const done = useRef(false);
  const [mode, setMode] = useState<Mode>("system");
  const print = (m: Mode) => { if (m === "tablet") window.location.href = `rawbt:base64,${raw}`; else window.print(); };
  useEffect(() => {
    // Android print services choose the paper themselves: the print styles then stretch the receipt to its width.
    if (/Android/i.test(navigator.userAgent)) document.documentElement.classList.add("android");
    let m: Mode = "system";
    try { if (localStorage.getItem(KEY) === "tablet") m = "tablet"; } catch { /* storage blocked: keep the default */ }
    setMode(m);
    if (!auto || done.current) return;
    done.current = true;
    // Drop ?print=1 so a refresh or the back button does not print a second copy.
    window.history.replaceState(null, "", window.location.pathname);
    setTimeout(() => print(m), 300);
  }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (m: Mode) => { setMode(m); try { localStorage.setItem(KEY, m); } catch { /* not remembered */ } };
  return (
    <>
      <button className="btn" onClick={() => print(mode)}>🖨 {label}</button>
      <details className="order-last basis-full text-[13px] text-muted">
        <summary className="cursor-pointer">{mode === "tablet" ? labels.tablet : labels.system}</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className={`btn btn-sm ${mode === "system" ? "btn-primary" : ""}`} onClick={() => choose("system")}>{labels.system}</button>
          <button className={`btn btn-sm ${mode === "tablet" ? "btn-primary" : ""}`} onClick={() => choose("tablet")}>{labels.tablet}</button>
        </div>
        <p className="mt-1">{labels.hint}</p>
      </details>
    </>
  );
}
