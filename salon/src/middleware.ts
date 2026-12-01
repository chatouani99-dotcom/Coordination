import { NextResponse, type NextRequest } from "next/server";

// The salon has one address. The hosting also answers on the temporary name the site was created with
// (it cannot be detached from the site without deleting the site); anyone arriving there is sent to the real one.
const CANONICAL = process.env.CANONICAL_HOST ?? "velours.mondesignweb.com";

export function middleware(req: NextRequest) {
  // Maintenance calls (backup, comparison) still reach the old name while a move is in progress.
  if (req.nextUrl.pathname.startsWith("/api/setup")) return NextResponse.next();
  const hosts = [req.headers.get("x-forwarded-host"), req.headers.get("host")].filter(Boolean).map((h) => h!.split(",")[0].trim().toLowerCase().replace(/:\d+$/, ""));
  // Only a request that clearly came in under the temporary name is moved; anything else is served as it is.
  if (!hosts.length || hosts.includes(CANONICAL) || !hosts.every((h) => h.endsWith(".hostingersite.com"))) return NextResponse.next();
  return NextResponse.redirect(`https://${CANONICAL}${req.nextUrl.pathname}${req.nextUrl.search}`, 308);
}
