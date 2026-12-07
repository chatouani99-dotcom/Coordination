import Image from "next/image";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Image src="/logo-chattal.png" alt="CHATTAL Ingénierie & Coordination" width={300} height={100} priority unoptimized className="mx-auto mb-5 h-20 w-auto" />
        <div className="card border-t-[3px] border-t-brand p-6">{children}</div>
      </div>
    </main>
  );
}
