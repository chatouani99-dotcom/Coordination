"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type GalleryItem = { versionId: string; fileName: string; isImage: boolean };

/**
 * Vignettes des fichiers joints. Une photo s'ouvre dans une visionneuse plein écran :
 * balayage du doigt ou flèches pour passer d'une photo à l'autre, Échap ou un toucher sur le fond pour fermer.
 * Les autres fichiers (PDF…) s'ouvrent comme avant, dans un nouvel onglet.
 */
export function Gallery({ items, labels }: { items: GalleryItem[]; labels: { close: string; previous: string; next: string } }) {
  const images = items.filter((i) => i.isImage);
  const [open, setOpen] = useState<number | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const go = useCallback((d: number) => setOpen((i) => (i == null ? i : (i + d + images.length) % images.length)), [images.length]);

  useEffect(() => {
    if (open == null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); else if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); };
    document.addEventListener("keydown", onKey);
    // La page derrière ne défile pas pendant que la visionneuse est ouverte.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [open, go]);

  const current = open == null ? null : images[open];
  return (
    <>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {items.map((p) => p.isImage ? (
          <button key={p.versionId} type="button" onClick={() => setOpen(images.indexOf(p))} title={p.fileName} className="rounded-md focus-visible:outline-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- fichier privé servi après contrôle des droits */}
            <img src={`/fichiers/${p.versionId}`} alt={p.fileName} loading="lazy" className="size-16 rounded-md border border-line object-cover" />
          </button>
        ) : (
          <a key={p.versionId} href={`/fichiers/${p.versionId}`} target="_blank" rel="noopener" title={p.fileName}
            className="grid size-16 place-items-center rounded-md border border-line bg-sunk px-1 text-center text-[11px] leading-tight break-all text-muted">{(p.fileName.split(".").pop() ?? "").toUpperCase().slice(0, 4) || "PDF"}</a>
        ))}
      </div>
      {current && (
        <div role="dialog" aria-modal="true" aria-label={current.fileName} dir="ltr" className="fixed inset-0 z-50 flex flex-col bg-black/90 text-white"
          onClick={() => setOpen(null)}
          onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
          onTouchEnd={(e) => {
            const s = touch.current; touch.current = null;
            if (!s) return;
            const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
            // Balayage horizontal net : photo suivante ou précédente. Balayage vers le bas : fermer.
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
            else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) setOpen(null);
          }}>
          <div className="flex items-center gap-3 px-4 py-3 text-sm" onClick={(e) => e.stopPropagation()}>
            <span className="num rounded-full bg-white/15 px-2.5 py-0.5 font-semibold">{(open ?? 0) + 1} / {images.length}</span>
            <span className="min-w-0 flex-1 truncate opacity-80">{current.fileName}</span>
            <button type="button" onClick={() => setOpen(null)} aria-label={labels.close} className="grid size-10 place-items-center rounded-full bg-white/15 text-xl leading-none hover:bg-white/25">×</button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- fichier privé servi après contrôle des droits */}
            <img key={current.versionId} src={`/fichiers/${current.versionId}`} alt={current.fileName} className="max-h-full max-w-full rounded object-contain select-none" draggable={false} onClick={(e) => e.stopPropagation()} />
            {images.length > 1 && (
              <>
                <button type="button" aria-label={labels.previous} onClick={(e) => { e.stopPropagation(); go(-1); }} className="absolute start-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-2xl leading-none hover:bg-black/70">‹</button>
                <button type="button" aria-label={labels.next} onClick={(e) => { e.stopPropagation(); go(1); }} className="absolute end-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-2xl leading-none hover:bg-black/70">›</button>
              </>
            )}
          </div>
          {images.length > 1 && (
            <div className="flex justify-center gap-1.5 pb-4" onClick={(e) => e.stopPropagation()}>
              {images.map((p, i) => <button key={p.versionId} type="button" aria-label={`${i + 1}`} onClick={() => setOpen(i)} className={`size-2 rounded-full ${i === open ? "bg-white" : "bg-white/35"}`} />)}
            </div>
          )}
        </div>
      )}
    </>
  );
}
