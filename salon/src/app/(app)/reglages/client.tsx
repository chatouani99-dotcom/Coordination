"use client";
import { useState } from "react";
import type { Result } from "../../actions";
import { ActionForm } from "@/components/form";

/** Two taps on purpose: this ends every session in the salon. */
export function SignOutAll({ action, label, hint }: { action: (prev: Result) => Promise<Result>; label: string; hint: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <ActionForm action={action} onOk={() => window.location.assign("/login")} className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
      {armed ? <button className="btn border-crit bg-crit text-white">{label} ✓</button> : <button type="button" className="btn btn-danger" onClick={() => setArmed(true)}>{label}</button>}
      <p className="basis-full text-[13px] text-muted">{hint}</p>
    </ActionForm>
  );
}
