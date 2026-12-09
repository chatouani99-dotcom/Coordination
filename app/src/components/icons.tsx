// Petites icônes au trait, dessinées sur une grille de 24 px.
const P: Record<string, string> = {
  works: "M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6",
  reserves: "M12 9v4m0 4h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  dossiers: "M9 11l2 2 4-4M5 3h14a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z",
  documents: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6M9 17h6",
  meetings: "M8 3v4m8-4v4M4 9h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z",
  journal: "M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2V5Zm0 14a2 2 0 0 1 2-2h12M9 7h5",
  reports: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  team: "M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm11.5 9v-1a4 4 0 0 0-3-3.9M15.5 4.1a3.5 3.5 0 0 1 0 6.8",
  planning: "M4 6h9M9 12h11M4 18h8",
  finances: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 3h18M7 15h4",
  menu: "M4 7h16M4 12h16M4 17h16",
  back: "M15 5l-7 7 7 7",
  chevron: "M9 5l7 7-7 7",
  edit: "M4 20h4L19 9l-4-4L4 16v4Zm10-13 4 4",
  download: "M12 4v11m0 0-4-4m4 4 4-4M5 20h14",
};

export function Icon({ name, className = "size-5" }: { name: keyof typeof P | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`flex-none rtl:-scale-x-100 ${className}`} aria-hidden>
      <path d={P[name] ?? ""} />
    </svg>
  );
}
