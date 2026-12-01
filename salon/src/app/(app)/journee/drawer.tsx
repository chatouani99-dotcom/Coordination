"use client";
import { useEffect, useState } from "react";
import { noteDrawerOpened } from "../../actions";
import { readMode, sendRaw } from "@/lib/printer";

/** Shown on devices that talk to the receipt printer directly: opens the drawer without a sale, and records who did it. */
export function OpenDrawer({ bytes, label }: { bytes: string; label: string }) {
  const [direct, setDirect] = useState(false);
  useEffect(() => { setDirect(readMode() !== "system"); }, []);
  if (!direct) return null;
  return <button type="button" className="btn btn-sm" onClick={() => { noteDrawerOpened().catch(() => {}); void sendRaw(bytes); }}>{label}</button>;
}

/** Prints a roll document (a pay sheet) on devices that talk to the receipt printer directly. */
export function RollPrint({ bytes, label }: { bytes: string; label: string }) {
  const [direct, setDirect] = useState(false);
  useEffect(() => { setDirect(readMode() !== "system"); }, []);
  if (!direct) return null;
  return <button type="button" className="btn btn-sm" aria-label={label} title={label} onClick={() => { void sendRaw(bytes); }}>🖨</button>;
}
