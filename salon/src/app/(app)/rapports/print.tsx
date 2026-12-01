"use client";
export function PrintPage({ label }: { label: string }) {
  return <button className="btn btn-primary" onClick={() => window.print()}>🖨 {label}</button>;
}
