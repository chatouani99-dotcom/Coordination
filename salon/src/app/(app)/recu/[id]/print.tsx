"use client";
import { useEffect, useRef } from "react";

/** Prints the receipt; right after payment it prints by itself, once. */
export function PrintButton({ label, auto }: { label: string; auto: boolean }) {
  const done = useRef(false);
  useEffect(() => {
    if (!auto || done.current) return;
    done.current = true;
    // Drop ?print=1 so a refresh or the back button does not print a second copy.
    window.history.replaceState(null, "", window.location.pathname);
    setTimeout(() => window.print(), 300);
  }, [auto]);
  return <button className="btn" onClick={() => window.print()}>🖨 {label}</button>;
}
