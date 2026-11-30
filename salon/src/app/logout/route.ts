import { destroySession } from "@/lib/auth";

/** Plain form post: signing out must work even when the page's scripts are stale or still loading. */
export async function POST() {
  await destroySession();
  return new Response(null, { status: 303, headers: { Location: "/login" } });
}
