"use client";
import { useEffect, useState } from "react";
import { noteDrawerOpened } from "../../actions";

/** Shown on devices that print through the tablet app: opens the drawer without a sale, and records who did it. */
export function OpenDrawer({ bytes, label }: { bytes: string; label: string }) {
  const [tablet, setTablet] = useState(false);
  useEffect(() => { try { setTablet(localStorage.getItem("vdm_print_mode") === "tablet"); } catch { /* storage blocked */ } }, []);
  if (!tablet) return null;
  return <a className="btn btn-sm" href={`rawbt:base64,${bytes}`} onClick={() => { noteDrawerOpened().catch(() => {}); }}>{label}</a>;
}
