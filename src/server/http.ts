import { z } from "zod";
import { getAuth } from "./auth";
import { getEnv, type Env } from "./env";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function json(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(data), { ...init, headers });
}

export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, "Pedido inválido");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, issue?.message ?? "Datos inválidos", {
      issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })),
    });
  }
  return parsed.data;
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Turns thrown HttpErrors into JSON responses. */
export function route<C>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) {
        return json({ error: e.message, ...e.extra }, { status: e.status });
      }
      console.error(e);
      return json({ error: "Algo salió mal. Probá de nuevo." }, { status: 500 });
    }
  };
}

export type Admin = { id: string; email: string; name: string };

/** Every admin route checks the Better Auth session before touching data. */
export async function requireAdmin(req: Request, env: Env = getEnv()): Promise<Admin> {
  const s = await getAuth(env).api.getSession({ headers: req.headers });
  if (!s?.user) throw new HttpError(401, "Tenés que iniciar sesión");
  return { id: s.user.id, email: s.user.email, name: s.user.name };
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    "0.0.0.0"
  );
}

export function isSecureRequest(req: Request): boolean {
  return new URL(req.url).protocol === "https:";
}
