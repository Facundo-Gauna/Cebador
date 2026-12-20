import type { z } from "zod";
import type { McpScope } from "@/lib/mcp-scopes";
import type { DB } from "../db";
import type { Env } from "../env";

/** Who is calling: the admin who authorized the connection and the app (OAuth client). */
export type McpCtx = {
  db: DB;
  env: Env;
  userId: string;
  clientId: string;
  scopes: McpScope[];
};

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string };

export type ToolOutput = {
  content: ContentBlock[];
  /** What the call touched, for the activity log (for example "cliente:abc"). */
  target: string;
};

export type ToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
};

export type ToolDef<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  title: string;
  description: string;
  /** The permission the connection needs to see and use the tool. */
  scope: McpScope;
  input: S;
  annotations: ToolAnnotations;
  run: (ctx: McpCtx, args: z.output<S>) => Promise<ToolOutput>;
};

export function defineTool<S extends z.ZodObject>(def: ToolDef<S>): ToolDef<S> {
  return def;
}

/** A JSON result the model can read. */
export function jsonOut(value: unknown, target = ""): ToolOutput {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }], target };
}

export function textOut(text: string, target = ""): ToolOutput {
  return { content: [{ type: "text", text }], target };
}

/** The model never sees a client's full code, only how it ends. */
export function maskedCode(last4: string): string {
  return `••••-${last4}`;
}

/** Dates go out as ISO strings, or null. */
export function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}
