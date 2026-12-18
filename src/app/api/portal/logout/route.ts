import { json, route } from "@/server/http";
import { clearPortalCookie } from "@/server/portal-session";

export const POST = route(async (req) => json({ ok: true }, { headers: { "set-cookie": clearPortalCookie(req) } }));
