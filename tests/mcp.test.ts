import { describe, expect, it } from "vitest";
import { user } from "@/db/schema";
import { acceptedScope, cebadorScopes, MCP_SCOPES, type McpScope } from "@/lib/mcp-scopes";
import { getDb } from "@/server/db";
import { HttpError } from "@/server/errors";
import { publishTemplate } from "@/server/templates";
import { effectiveScopes, parseStoredScopes } from "@/server/mcp/connections";
import { readDeleteKey, signDeleteKey } from "@/server/mcp/delete";
import { ALL_TOOLS, callTool, toolsFor } from "@/server/mcp/server";
import type { McpCtx } from "@/server/mcp/tool";
import { fakeEnv } from "./helpers/fake-env";

function tool(name: string) {
  const t = ALL_TOOLS.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
}

async function setup(scopes: McpScope[] = [...MCP_SCOPES]) {
  const env = fakeEnv();
  const db = getDb(env);
  await db.insert(user).values({ id: "u1", name: "Facu", email: "facu@example.com" });
  const ctx: McpCtx = { db, env, userId: "u1", clientId: "claude", scopes };
  return { env, db, ctx };
}

/** Calls a tool the way the MCP server does and returns its text and error flag. */
async function call(ctx: McpCtx, name: string, args: Record<string, unknown>) {
  const r = await callTool(ctx, tool(name), tool(name).input.parse(args));
  const text = r.content.map((c) => (c.type === "text" ? c.text : `[${c.type}]`)).join("\n");
  return { text, isError: "isError" in r && r.isError === true, json: () => JSON.parse(text) };
}

async function publishedTemplate(ctx: McpCtx, aiConsent: boolean) {
  const draft = await call(ctx, "crear_borrador", {
    plantilla: {
      title: "Proyecto a medida",
      consentText: "Acepto",
      aiConsent,
      sections: [
        {
          title: "El negocio",
          questions: [
            { type: "short_text", prompt: "¿Cómo se llama?", config: {} },
            { type: "photo", prompt: "Fotos del local", config: {} },
          ],
        },
      ],
    },
  });
  const { id } = draft.json();
  await publishTemplate(ctx.db, id, ctx.userId);
  return id as string;
}

describe("MCP permissions", () => {
  it("shows each connection only the tools its permissions allow", () => {
    const read = toolsFor(["cebador:leer"]).map((t) => t.name);
    expect(read).toContain("ver_respuestas");
    expect(read).not.toContain("crear_cliente");
    expect(read.some((n) => n.startsWith("borrar_"))).toBe(false);
    expect(toolsFor([])).toEqual([]);
    expect(new Set(ALL_TOOLS.map((t) => t.name)).size).toBe(ALL_TOOLS.length);
  });

  it("marks every delete tool as destructive and every read tool as read only", () => {
    for (const t of ALL_TOOLS) {
      if (t.scope === "cebador:borrar") expect(t.annotations.destructiveHint).toBe(true);
      if (t.scope === "cebador:leer") expect(t.annotations.readOnlyHint).toBe(true);
      if (t.scope === "cebador:escribir") expect(t.annotations.destructiveHint).toBe(false);
    }
  });

  it("keeps only the Cebador permissions that were asked for and ticked", () => {
    expect(acceptedScope("openid offline_access cebador:leer cebador:escribir cebador:borrar", ["cebador:leer", "cebador:borrar"])).toBe(
      "openid offline_access cebador:leer cebador:borrar",
    );
    expect(acceptedScope("cebador:leer", ["cebador:leer", "cebador:escribir"])).toBe("cebador:leer");
    expect(cebadorScopes("profile cebador:escribir otra")).toEqual(["cebador:escribir"]);
  });

  it("drops permissions the consent no longer has, so revoking works at once", () => {
    expect(parseStoredScopes('["cebador:leer","offline_access"]')).toEqual(["cebador:leer", "offline_access"]);
    expect(parseStoredScopes("cebador:leer cebador:escribir")).toEqual(["cebador:leer", "cebador:escribir"]);
    expect(effectiveScopes("cebador:leer cebador:borrar", ["cebador:leer"])).toEqual(["cebador:leer"]);
    expect(effectiveScopes("cebador:leer", [])).toEqual([]);
  });

  it("refuses a tool outside the connection's permissions and logs it", async () => {
    const { ctx, env } = await setup(["cebador:leer"]);
    const r = await call(ctx, "crear_cliente", { nombre: "Ana" });
    expect(r.isError).toBe(true);
    const log = env.DB.db.prepare("select tool, ok from mcp_log").all();
    expect(log).toEqual([{ tool: "crear_cliente", ok: 0 }]);
  });
});

describe("MCP tools", () => {
  it("creates, finds and edits clients with the panel's rules", async () => {
    const { ctx } = await setup();
    const bad = await call(ctx, "crear_cliente", { nombre: "Ana", mail: "no-es-un-mail" });
    expect(bad.isError).toBe(true);
    const { id } = (await call(ctx, "crear_cliente", { nombre: "Ana Pérez", empresa: "Panadería Sol", mail: "Ana@Sol.com" })).json();
    const found = (await call(ctx, "buscar_clientes", { texto: "panader" })).json();
    expect(found.map((c: { id: string }) => c.id)).toEqual([id]);
    expect(found[0].mail).toBe("ana@sol.com");
    await call(ctx, "editar_cliente", { cliente_id: id, telefono: "1122334455" });
    const card = (await call(ctx, "ver_cliente", { cliente_id: id })).json();
    expect(card.telefono).toBe("1122334455");
    expect(card.nombre).toBe("Ana Pérez");
  });

  it("never hands the full code to the model", async () => {
    const { ctx, env } = await setup();
    const { id: clientId } = (await call(ctx, "crear_cliente", { nombre: "Ana", mail: "ana@sol.com" })).json();
    const templateId = await publishedTemplate(ctx, true);
    const out = await call(ctx, "asignar_plantilla", { cliente_id: clientId, plantilla_id: templateId });
    expect(out.isError).toBe(false);
    const { id, codigo } = out.json();
    const row = env.DB.db.prepare("select code_last4 from assignments where id = ?").get(id) as { code_last4: string };
    expect(codigo).toBe(`••••-${row.code_last4}`);
    expect(out.text).not.toMatch(/[A-Z0-9]{4}-[A-Z0-9]{4}-/);

    const mail = (await call(ctx, "preparar_mail_codigo", { cuestionario_id: id, mensaje: "¡Gracias por la charla!" })).json();
    expect(mail.para).toBe("ana@sol.com");
    expect(mail.vista_previa).toContain(`••••-${row.code_last4}`);
    expect(mail.vista_previa).toContain("¡Gracias por la charla!");
    expect(env.DB.db.prepare("select status, to_email from code_emails").all()).toEqual([
      { status: "pending", to_email: "ana@sol.com" },
    ]);
  });

  it("only edits drafts, and copies a published template instead", async () => {
    const { ctx } = await setup();
    const templateId = await publishedTemplate(ctx, true);
    const edit = await call(ctx, "editar_borrador", { plantilla_id: templateId, plantilla: { title: "Otra", sections: [] } });
    expect(edit.isError).toBe(true);
    expect(edit.text).toContain("crear_borrador");
    const copy = (await call(ctx, "crear_borrador", { copiar_de: templateId })).json();
    const view = (await call(ctx, "ver_plantilla", { plantilla_id: copy.id })).json();
    expect(view.estado).toBe("borrador");
    expect(view.plantilla.title).toBe("Proyecto a medida (copia)");
    const original = (await call(ctx, "ver_plantilla", { plantilla_id: templateId })).json();
    expect(original.estado).toBe("publicada");
    // The copy got its own ids: the original's question ids stay unique.
    expect(view.plantilla.sections[0].questions[0].id).not.toBe(original.plantilla.sections[0].questions[0].id);
  });

  it("refuses drafts that point at images that don't exist", async () => {
    const { ctx } = await setup();
    const r = await call(ctx, "crear_borrador", {
      plantilla: {
        title: "Con imagen",
        sections: [{ title: "P", content: { text: "", attachments: [{ type: "image", mediaId: "nada" }] }, questions: [] }],
      },
    });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("nada");
  });

  it("gives only the text of answers when the consent didn't mention AI", async () => {
    const { ctx, env } = await setup();
    const { id: clientId } = (await call(ctx, "crear_cliente", { nombre: "Ana" })).json();
    const templateId = await publishedTemplate(ctx, false);
    const { id } = (await call(ctx, "asignar_plantilla", { cliente_id: clientId, plantilla_id: templateId })).json();
    const snapshot = JSON.parse(
      (env.DB.db.prepare("select snapshot from assignments where id = ?").get(id) as { snapshot: string }).snapshot,
    );
    env.DB.db
      .prepare(`insert into answers (id, assignment_id, question_id, value) values ('a1', ?, ?, '"Panadería Sol"')`)
      .run(id, snapshot.sections[0].questions[0].id);
    const photoQ = snapshot.sections[0].questions[1].id;
    env.DB.db
      .prepare(
        `insert into answer_files (id, assignment_id, question_id, r2_key, kind, mime, bytes, status) values ('f1', ?, ?, 'answers/f1.webp', 'photo', 'image/webp', 2048, 'ready')`,
      )
      .run(id, photoQ);
    const md = await call(ctx, "ver_respuestas", { cuestionario_id: id });
    expect(md.text).toContain("Panadería Sol");
    expect(md.text).toContain("Aviso sin IA");
    expect(md.text).not.toContain("f1");
    const file = await call(ctx, "ver_archivo", { archivo_id: "f1" });
    expect(file.isError).toBe(true);
  });

  it("lists files with their ids and shows photos when the consent mentions AI", async () => {
    const { ctx, env } = await setup();
    const { id: clientId } = (await call(ctx, "crear_cliente", { nombre: "Ana" })).json();
    const templateId = await publishedTemplate(ctx, true);
    const { id } = (await call(ctx, "asignar_plantilla", { cliente_id: clientId, plantilla_id: templateId })).json();
    const snapshot = JSON.parse(
      (env.DB.db.prepare("select snapshot from assignments where id = ?").get(id) as { snapshot: string }).snapshot,
    );
    env.DB.db
      .prepare(
        `insert into answer_files (id, assignment_id, question_id, r2_key, kind, mime, bytes, status) values ('f1', ?, ?, 'answers/f1.webp', 'photo', 'image/webp', 3, 'ready')`,
      )
      .run(id, snapshot.sections[0].questions[1].id);
    await env.FILES.put("answers/f1.webp", new Uint8Array([1, 2, 3]));
    const md = await call(ctx, "ver_respuestas", { cuestionario_id: id });
    expect(md.text).toContain("`f1`");
    expect(md.text).not.toContain("Aviso sin IA");
    const file = await callTool(ctx, tool("ver_archivo"), { archivo_id: "f1" });
    expect(file.content[0]).toEqual({ type: "image", data: "AQID", mimeType: "image/webp" });
  });

  it("deletes only in two steps, with a key bound to the connection", async () => {
    const { ctx, env } = await setup();
    const { id } = (await call(ctx, "crear_cliente", { nombre: "Para borrar" })).json();
    const preview = (await call(ctx, "borrar_cliente", { cliente_id: id })).json();
    expect(preview.se_borraria.que).toContain("Para borrar");
    // Nothing was deleted yet.
    expect(env.DB.db.prepare("select count(*) as n from clients").get()).toEqual({ n: 1 });

    const other = { ...ctx, clientId: "otra-app" };
    const wrong = await call(other, "confirmar_borrado", { clave: preview.clave_de_confirmacion });
    expect(wrong.isError).toBe(true);

    const done = await call(ctx, "confirmar_borrado", { clave: preview.clave_de_confirmacion });
    expect(done.json()).toMatchObject({ hecho: true, que: "cliente", borrado: true });
    expect(env.DB.db.prepare("select count(*) as n from clients").get()).toEqual({ n: 0 });
  });

  it("refuses to delete a client with questionnaires, and archives assigned templates", async () => {
    const { ctx } = await setup();
    const { id: clientId } = (await call(ctx, "crear_cliente", { nombre: "Ana" })).json();
    const templateId = await publishedTemplate(ctx, true);
    await call(ctx, "asignar_plantilla", { cliente_id: clientId, plantilla_id: templateId });
    expect((await call(ctx, "borrar_cliente", { cliente_id: clientId })).isError).toBe(true);
    const p = (await call(ctx, "borrar_plantilla", { plantilla_id: templateId })).json();
    expect(p.se_borraria.despues).toContain("se archiva");
    const done = (await call(ctx, "confirmar_borrado", { clave: p.clave_de_confirmacion })).json();
    expect(done.archivada).toBe(true);
  });

  it("delete keys expire and can't be forged", async () => {
    const { ctx } = await setup();
    const old = await signDeleteKey(ctx, "cliente", "c1", Date.now() - 10 * 60 * 1000);
    await expect(readDeleteKey(ctx, old)).rejects.toBeInstanceOf(HttpError);
    const fresh = await signDeleteKey(ctx, "cliente", "c1");
    await expect(readDeleteKey(ctx, `${fresh}x`)).rejects.toBeInstanceOf(HttpError);
    await expect(readDeleteKey(ctx, fresh)).resolves.toMatchObject({ a: "cliente", id: "c1" });
  });

  it("revokes and reopens a questionnaire", async () => {
    const { ctx } = await setup();
    const { id: clientId } = (await call(ctx, "crear_cliente", { nombre: "Ana" })).json();
    const templateId = await publishedTemplate(ctx, true);
    const { id } = (await call(ctx, "asignar_plantilla", { cliente_id: clientId, plantilla_id: templateId })).json();
    expect((await call(ctx, "revocar_codigo", { cuestionario_id: id })).json().estado).toBe("revoked");
    expect((await call(ctx, "preparar_mail_codigo", { cuestionario_id: id })).isError).toBe(true);
    expect((await call(ctx, "reabrir_cuestionario", { cuestionario_id: id })).json().estado).toBe("reopened");
  });
});

describe("Ajustes > Conexiones", () => {
  it("shows one connection per app even with two consent rows, and revoking removes both", async () => {
    const { listConnections, revokeConnection } = await import("@/server/mcp/connections");
    const { ctx, env } = await setup();
    const sql = env.DB.db;
    sql.prepare(`insert into oauth_client (id, client_id, name, redirect_uris) values ('oc1', 'app1', 'Claude', '["https://claude.ai/cb"]')`).run();
    sql.prepare(`insert into oauth_consent (id, client_id, user_id, scopes, updated_at) values ('k1', 'app1', 'u1', '["cebador:leer"]', 1000)`).run();
    sql.prepare(`insert into oauth_consent (id, client_id, user_id, scopes, updated_at) values ('k2', 'app1', 'u1', '["cebador:leer","cebador:escribir"]', 2000)`).run();
    const list = await listConnections(ctx.db, "u1");
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "k2", name: "Claude", scopes: ["cebador:leer", "cebador:escribir"] });
    expect(await revokeConnection(ctx.db, "u1", "k2")).toBe(true);
    expect(sql.prepare("select count(*) as n from oauth_consent").get()).toEqual({ n: 0 });
  });
});
