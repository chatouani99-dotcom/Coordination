"use client";
import { useEffect, useState } from "react";
import { readMode, saveMode, sendRaw, usbSend, usbSupported, type PrintMode } from "@/lib/printer";
import type { Result } from "@/lib/action-kit";
import { ActionForm } from "@/components/form";

/** Two taps on purpose: this ends every session in the salon. */
export function SignOutAll({ action, label, hint }: { action: (prev: Result) => Promise<Result>; label: string; hint: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <ActionForm action={action} onOk={() => window.location.assign("/login")} className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
      {/* Distinct keys: without them the first tap would turn this same button into the submit button and send the form at once. */}
      {armed ? <button key="go" className="btn border-crit bg-crit text-white">{label} ✓</button> : <button key="arm" type="button" className="btn btn-danger" onClick={() => setArmed(true)}>{label}</button>}
      <p className="basis-full text-[13px] text-muted">{hint}</p>
    </ActionForm>
  );
}

/**
 * Printer set-up helpers: a test ticket and the drawer. Nothing is recorded as a sale.
 * They go through the RawBT app, or straight down the USB cable once that way has been chosen here.
 */
export function PrinterTools({ test, drawer, labels, onDrawer }: { test: string; drawer: string; labels: { test: string; drawer: string; usb: string; usbOn: string; usbOff: string; failed: string }; onDrawer: () => Promise<Result> }) {
  const [mode, setMode] = useState<PrintMode>("system");
  const [usbOk, setUsbOk] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => { setMode(readMode()); setUsbOk(usbSupported()); }, []);
  const send = async (b: string) => { const r = await sendRaw(b); setNote(r === "ok" ? "" : labels.failed); };
  // The first USB print doubles as the pairing: the browser shows its device list, then remembers the printer.
  const pair = async () => { const r = await usbSend(test, true); if (r === "ok") { saveMode("usb"); setMode("usb"); setNote(labels.usbOn); } else setNote(labels.failed); };
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn" onClick={() => { void send(test); }}>🖨 {labels.test}</button>
      <button type="button" className="btn" onClick={() => { onDrawer().catch(() => {}); void send(drawer); }}>{labels.drawer}</button>
      {usbOk && (mode === "usb"
        ? <button type="button" className="btn btn-sm" onClick={() => { saveMode("tablet"); setMode("tablet"); setNote(""); }}>{labels.usbOff}</button>
        : <button type="button" className="btn btn-primary" onClick={() => { void pair(); }}>🔌 {labels.usb}</button>)}
      {note && <p className="basis-full text-sm font-semibold">{note}</p>}
    </div>
  );
}
