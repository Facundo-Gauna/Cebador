import { json, requireAdmin, route } from "@/server/http";

export const GET = route(async (req) => json({ admin: await requireAdmin(req) }));
