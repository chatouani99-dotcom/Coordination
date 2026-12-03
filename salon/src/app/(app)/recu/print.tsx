"use client";
import { useEffect, useRef, useState } from "react";
import { readMode, saveMode, usbSend, usbSupported, type PrintMode } from "@/lib/printer";

type Labels = { system: string; tablet: string; usb: string; hint: string; needTap: string; failed: string };

/**
 * Prints the receipt; right after payment it prints by itself, once.
 * Each device remembers how it prints: the system print window (computer), the RawBT helper app (Android tablet),
 * or straight to a printer on a USB cable.
 */
export function PrintButton({ label, auto, raw, labels }: { label: string; auto: boolean; raw: string; labels: Labels }) {
  const done = useRef(false);
  const [mode, setMode] = useState<PrintMode>("system");
  const [usbOk, setUsbOk] = useState(false);
  const [note, setNote] = useState("");
  const print = async (m: PrintMode, tapped: boolean) => {
    setNote("");
    if (m === "tablet") window.location.href = `rawbt:base64,${raw}`;
    else if (m === "usb") { const r = await usbSend(raw, tapped); if (r !== "ok") setNote(r === "need-tap" ? labels.needTap : labels.failed); }
    else window.print();
  };
  useEffect(() => {
    // Android print services choose the paper themselves: the print styles then stretch the receipt to its width.
    if (/Android/i.test(navigator.userAgent)) document.documentElement.classList.add("android");
    const m = readMode();
    setMode(m); setUsbOk(usbSupported());
    if (!auto || done.current) return;
    done.current = true;
    // Drop ?print=1 so a refresh or the back button does not print a second copy.
    const u = new URL(window.location.href); u.searchParams.delete("print"); window.history.replaceState(null, "", u.pathname + u.search);
    setTimeout(() => { void print(m, false); }, 300);
  }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (m: PrintMode) => { setMode(m); saveMode(m); setNote(""); };
  const name = { system: labels.system, tablet: labels.tablet, usb: labels.usb };
  return (
    <>
      <button className="btn" onClick={() => { void print(mode, true); }}>🖨 {label}</button>
      {note && <p className="order-last basis-full rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold">{note}</p>}
      <details className="order-last basis-full text-[13px] text-muted">
        <summary className="cursor-pointer">{name[mode]}</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {(["system", "tablet", "usb"] as const).filter((m) => m !== "usb" || usbOk).map((m) => (
            <button key={m} className={`btn btn-sm ${mode === m ? "btn-primary" : ""}`} onClick={() => choose(m)}>{name[m]}</button>
          ))}
        </div>
        <p className="mt-1">{labels.hint}</p>
      </details>
    </>
  );
}
