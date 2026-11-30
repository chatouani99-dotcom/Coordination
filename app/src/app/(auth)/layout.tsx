export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-lg bg-brand text-lg font-bold tracking-wider text-white">C</div>
          <div>
            <div className="text-lg font-bold tracking-[.14em]">CHATTAL</div>
            <div className="text-[13px] text-muted">Project Control</div>
          </div>
        </div>
        <div className="card p-6">{children}</div>
      </div>
    </main>
  );
}
