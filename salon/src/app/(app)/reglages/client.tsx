"use client";
import { useState } from "react";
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
 * Printer set-up helpers for the tablet: a test ticket and the drawer, sent straight to the RawBT app.
 * Nothing is recorded as a sale.
 */
export function PrinterTools({ test, drawer, labels, onDrawer }: { test: string; drawer: string; labels: { test: string; drawer: string }; onDrawer: () => Promise<Result> }) {
  return (
    <div className="flex flex-wrap gap-2">
      <a className="btn" href={`rawbt:base64,${test}`}>🖨 {labels.test}</a>
      <a className="btn" href={`rawbt:base64,${drawer}`} onClick={() => { onDrawer().catch(() => {}); }}>{labels.drawer}</a>
    </div>
  );
}
