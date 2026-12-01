// How this device reaches the receipt printer. Remembered per device.
//  - system: the device's print window (computer);
//  - tablet: the RawBT helper app (Android), through a rawbt: link;
//  - usb: straight to a printer on a USB cable, from the browser itself (Chrome on Android or a computer). No helper app.
export type PrintMode = "system" | "tablet" | "usb";
export const MODE_KEY = "vdm_print_mode";

export function readMode(): PrintMode {
  try { const m = localStorage.getItem(MODE_KEY); if (m === "tablet" || m === "usb") return m; } catch { /* storage blocked: keep the default */ }
  return "system";
}
export function saveMode(m: PrintMode) { try { localStorage.setItem(MODE_KEY, m); } catch { /* not remembered */ } }

/* eslint-disable @typescript-eslint/no-explicit-any */
const usb = () => (typeof navigator === "undefined" ? undefined : (navigator as any).usb);
export const usbSupported = () => !!usb();

/** Finds, on a USB device, where to write: the bulk OUT endpoint of the printer interface (any bulk OUT one failing that). */
function target(dev: any): { cfg: number; iface: number; alt: number; ep: number } | null {
  let fallback: ReturnType<typeof target> = null;
  for (const c of dev.configurations ?? []) for (const i of c.interfaces ?? []) for (const a of i.alternates ?? []) {
    const out = (a.endpoints ?? []).find((e: any) => e.direction === "out" && e.type === "bulk");
    if (!out) continue;
    const t = { cfg: c.configurationValue, iface: i.interfaceNumber, alt: a.alternateSetting, ep: out.endpointNumber };
    if (a.interfaceClass === 7) return t;
    fallback ??= t;
  }
  return fallback;
}

/**
 * Sends raw ESC/POS bytes (base64) to the USB printer.
 * "need-tap": the browser has no printer it may use yet. It only shows its device list after a tap, so `ask` is set from buttons.
 */
export async function usbSend(b64: string, ask: boolean): Promise<"ok" | "need-tap" | "unsupported" | "failed"> {
  const api = usb();
  if (!api) return "unsupported";
  let dev: any;
  try {
    dev = ((await api.getDevices()) as any[]).find((d) => target(d));
    if (!dev && ask) dev = await api.requestDevice({ filters: [{ classCode: 7 }] });
  } catch { return "need-tap"; } // list closed without a choice
  if (!dev) return "need-tap";
  const t = target(dev);
  if (!t) return "failed";
  try {
    await dev.open();
    if (dev.configuration?.configurationValue !== t.cfg) await dev.selectConfiguration(t.cfg);
    await dev.claimInterface(t.iface);
    if (t.alt) await dev.selectAlternateInterface(t.iface, t.alt);
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    for (let i = 0; i < bytes.length; i += 4096) await dev.transferOut(t.ep, bytes.slice(i, i + 4096));
    await dev.releaseInterface(t.iface).catch(() => {});
    await dev.close().catch(() => {});
    return "ok";
  } catch {
    try { await dev.close(); } catch { /* already closed */ }
    return "failed";
  }
}

/** Sends bytes the way this device prints. Used by the buttons that have no paper version (drawer, test ticket). */
export async function sendRaw(b64: string): Promise<"ok" | "need-tap" | "unsupported" | "failed"> {
  if (readMode() === "usb") return usbSend(b64, true);
  window.location.href = `rawbt:base64,${b64}`;
  return "ok";
}
