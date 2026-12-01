"use client";
import { useState } from "react";
import { readMode, usbSend } from "@/lib/printer";

/**
 * Prints the page the way this device prints: on paper through the print window, or, where the device talks to the
 * receipt printer directly, as a roll version (`raw`).
 */
export function PrintPage({ label, raw, failed }: { label: string; raw?: string; failed?: string }) {
  const [note, setNote] = useState("");
  const print = async () => {
    const m = raw ? readMode() : "system";
    setNote("");
    if (m === "usb") { if ((await usbSend(raw!, true)) !== "ok") setNote(failed ?? ""); }
    else if (m === "tablet") window.location.href = `rawbt:base64,${raw}`;
    else window.print();
  };
  return <><button className="btn btn-primary" onClick={() => { void print(); }}>🖨 {label}</button>{note && <span className="self-center text-sm font-semibold text-crit">{note}</span>}</>;
}
