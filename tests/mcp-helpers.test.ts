import { afterEach, describe, expect, it, vi } from "vitest";
import { user } from "@/db/schema";
import { answersToMarkdown } from "@/lib/answers-markdown";
import { MCP_SCOPES } from "@/lib/mcp-scopes";
import { templateInputSchema, type TemplateSnapshot } from "@/lib/questions";
import { buildCodeEmail } from "@/server/code-email";
import { getDb } from "@/server/db";
import { HttpError } from "@/server/errors";
import { fillMissingIds, freshIds, parseDraft } from "@/server/mcp/drafts";
import { ALL_TOOLS, callTool } from "@/server/mcp/server";
import type { McpCtx } from "@/server/mcp/tool";
import { checkRemoteUrl, kindForMime, readCapped } from "@/server/mcp/uploads";
import { fakeEnv } from "./helpers/fake-env";

const tool = (name: string) => ALL_TOOLS.find((t) => t.name === name)!;

async function ctx(): Promise<McpCtx> {
  const env = fakeEnv();
  const db = getDb(env);
  await db.insert(user).values({ id: "u1", name: "Facu", email: "facu@example.com" });
  return { db, env, userId: "u1", clientId: "claude", scopes: [...MCP_SCOPES] };
}

afterEach(() => vi.unstubAllGlobals());

describe("drafts written by a model", () => {
  it("fills missing ids and keeps conditions pointing at the right question", () => {
    const tree = parseDraft({
      title: "T",
      sections: [
        {
          questions: [
            { id: "q1", type: "yes_no", prompt: "¿Tenés web?", config: {} },
            { type: "short_text", prompt: "¿Cuál?", config: {}, condition: { questionId: "q1", op: "eq", value: true } },
          ],
        },
      ],
    });
    const [q1, q2] = tree.sections[0].questions;
    expect(q1.id).not.toBe("q1");
    expect(q2.condition?.rules[0].questionId).toBe(q1.id);
    expect(tree.aiConsent).toBe(true);
    expect(tree.consentText).toContain("inteligencia artificial");
  });

  it("keeps the ids a template already has", () => {
    const parsed = templateInputSchema.parse(
      fillMissingIds({ title: "T", sections: [{ id: "s1", questions: [{ id: "keep", type: "short_text", config: {} }] }] }),
    );
    const tree = freshIds(parsed, new Set(["s1", "keep"]));
    expect(tree.sections[0].id).toBe("s1");
    expect(tree.sections[0].questions[0].id).toBe("keep");
  });

  it("explains what is wrong", () => {
    expect(() => parseDraft({ title: "", sections: [] })).toThrow(HttpError);
    try {
      parseDraft({ title: "T", sections: [{ questions: [{ type: "nope", config: {} }] }] });
    } catch (e) {
      expect((e as Error).message).toContain("sections.0.questions.0.type");
    }
  });
});

describe("uploads from a link", () => {
  it("only accepts public https links", () => {
    expect(checkRemoteUrl("https://example.com/a.png").hostname).toBe("example.com");
    for (const bad of [
      "http://example.com/a.png",
      "https://user:pass@example.com/a.png",
      "https://example.com:8443/a.png",
      "https://localhost/a.png",
      "https://127.0.0.1/a.png",
      "https://[::1]/a.png",
      "https://metadata.google.internal/x",
      "no es un link",
    ]) {
      expect(() => checkRemoteUrl(bad), bad).toThrow(HttpError);
    }
  });

  it("stops reading as soon as a file goes over the limit", async () => {
    const body = new Blob([new Uint8Array(10), new Uint8Array(10)]).stream();
    await expect(readCapped(body, 15)).rejects.toBeInstanceOf(HttpError);
    const ok = await readCapped(new Blob([new Uint8Array(10)]).stream(), 15);
    expect(ok.size).toBe(10);
  });

  it("knows which files are allowed", () => {
    expect(kindForMime("image/png")).toBe("image");
    expect(kindForMime("video/mp4; codecs=avc1")).toBe("video");
    expect(kindForMime("image/svg+xml")).toBeNull();
    expect(kindForMime("text/html")).toBeNull();
  });

  it("downloads an image and leaves it ready for a template", async () => {
    const c = await ctx();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new Uint8Array([1, 2, 3, 4]), { headers: { "content-type": "image/png", "content-length": "4" } })),
    );
    const r = await callTool(c, tool("subir_desde_link"), { url: "https://example.com/logo.png" });
    const out = JSON.parse((r.content[0] as { text: string }).text);
    expect(out).toMatchObject({ tipo: "image", bytes: 4, estado: "listo" });
    const env = c.env as unknown as ReturnType<typeof fakeEnv>;
    expect(env.FILES.objects.size).toBe(1);
  });

  it("refuses a link that redirects to a private address", async () => {
    const c = await ctx();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 302, headers: { location: "https://127.0.0.1/secret" } })),
    );
    const r = await callTool(c, tool("subir_desde_link"), { url: "https://example.com/logo.png" });
    expect("isError" in r && r.isError).toBe(true);
  });

  it("asks for an upload link and confirms it once the file is there", async () => {
    const c = await ctx();
    const asked = await callTool(c, tool("pedir_subida"), { mime: "image/webp", bytes: 3 });
    const plan = JSON.parse((asked.content[0] as { text: string }).text);
    expect(plan.modo).toBe("un_archivo");
    expect(plan.headers["content-type"]).toBe("image/webp");
    const env = c.env as unknown as ReturnType<typeof fakeEnv>;
    const notYet = await callTool(c, tool("confirmar_subida"), { archivo_id: plan.archivo_id });
    expect("isError" in notYet && notYet.isError).toBe(true);
    const key = (env.DB.db.prepare("select r2_key from media where id = ?").get(plan.archivo_id) as { r2_key: string }).r2_key;
    await env.FILES.put(key, new Uint8Array([1, 2, 3]));
    const done = await callTool(c, tool("confirmar_subida"), { archivo_id: plan.archivo_id });
    expect(JSON.parse((done.content[0] as { text: string }).text)).toMatchObject({ estado: "listo", usar_como: { type: "image" } });
  });

  it("refuses files over the panel's limits", async () => {
    const c = await ctx();
    const r = await callTool(c, tool("pedir_subida"), { mime: "image/png", bytes: 11 * 1024 * 1024 });
    expect("isError" in r && r.isError).toBe(true);
  });
});

describe("email with the code", () => {
  const base = {
    brandName: "Estudio Sur",
    clientName: "Ana Pérez",
    title: "Proyecto <web>",
    code: "ABCD-EFGH-JKLM",
    link: "https://cebador.example/r#ABCD-EFGH-JKLM",
    message: "",
    expiresAt: null,
  };

  it("has the code, the link and the brand, and escapes HTML", () => {
    const mail = buildCodeEmail({ ...base, message: "Gracias <b>por</b> todo" }, "");
    expect(mail.subject).toBe("Tu cuestionario para empezar");
    expect(mail.text).toContain("Hola Ana:");
    expect(mail.text).toContain("ABCD-EFGH-JKLM");
    expect(mail.text).toContain("Estudio Sur");
    expect(mail.html).toContain("Proyecto &lt;web&gt;");
    expect(mail.html).toContain("Gracias &lt;b&gt;por&lt;/b&gt; todo");
  });
});

describe("answers for a model", () => {
  const snapshot = {
    ...templateInputSchema.parse({
      title: "T",
      sections: [{ id: "s", title: "S", questions: [{ id: "f", type: "photo", prompt: "Fotos", config: {} }] }],
    }),
    templateId: "t",
    version: 1,
  } as TemplateSnapshot;

  it("lists each file with its id and size", () => {
    const md = answersToMarkdown({
      snapshot,
      answers: {},
      client: { name: "Ana" },
      files: [{ id: "abc", questionId: "f", kind: "photo", bytes: 1536 * 1024 }],
    });
    expect(md).toContain("- foto `abc` (1,5 MB)");
  });

  it("only counts files when they are withheld", () => {
    const md = answersToMarkdown({
      snapshot,
      answers: {},
      client: { name: "Ana" },
      files: [{ id: "abc", questionId: "f", kind: "photo", bytes: 10 }],
      filesWithheld: true,
    });
    expect(md).toContain("1 foto (no disponible: aviso sin IA)");
    expect(md).not.toContain("abc");
  });
});
