import "server-only";
import { timingSafeEqual } from "node:crypto";
import { sha256 } from "./crypto";

const same = (a: string, b: string) => a.length === b.length && a.length >= 16 && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const bearer = (req: Request) => req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";

/** Full maintenance key: migrations, first-start data, restore. Known only to the person who deploys. */
export const isSetupCall = (req: Request) => same(bearer(req), process.env.SETUP_SECRET ?? "");
/**
 * Key for the hourly scheduled call. Derived from the maintenance key but not reversible to it,
 * so the scheduler's command line (readable in the hosting panel) cannot be used to migrate or restore.
 */
export const cronToken = () => sha256(`cron:${process.env.SETUP_SECRET ?? ""}`);
export const isCronCall = (req: Request) => (process.env.SETUP_SECRET ?? "").length >= 16 && same(bearer(req), cronToken());
