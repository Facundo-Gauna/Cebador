import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { media } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { LIMITS } from "@/lib/questions";
import type { DB } from "../db";
import { HttpError } from "../errors";
import { deleteObjects, extForMime, newKey, presignPart, URL_TTL_SEC } from "../storage";
import { baseMime, checkMime, finishUpload, MIME, planUpload } from "../uploads";
import { defineTool, jsonOut } from "./tool";

type Kind = "image" | "video";

export function maxBytesFor(kind: Kind): number {
  return kind === "image" ? LIMITS.adminImage.maxBytes : LIMITS.adminVideoBytes;
}

export function kindForMime(mime: string): Kind | null {
  const m = baseMime(mime);
  if ((MIME.adminImage as readonly string[]).includes(m)) return "image";
  if ((MIME.adminVideo as readonly string[]).includes(m)) return "video";
  return null;
}

/** Admin files can use up to the space reserved for them (1 GB). */
async function assertRoom(db: DB, bytes: number) {
  const [r] = await db.select({ bytes: sql<number>`coalesce(sum(${media.bytes}), 0)` }).from(media);
  if (Number(r.bytes) + bytes > LIMITS.adminReservedBytes) {
    throw new HttpError(400, "No queda espacio en el 1 GB reservado para imágenes y videos de plantillas");
  }
}

/**
 * Only public https links: no credentials, no other ports. Workers' fetch also
 * refuses private addresses (`global_fetch_strictly_public`).
 */
export function checkRemoteUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, "Ese link no es válido");
  }
  if (url.protocol !== "https:") throw new HttpError(400, "Solo se aceptan links https");
  if (url.username || url.password) throw new HttpError(400, "El link no puede llevar usuario ni contraseña");
  if (url.port && url.port !== "443") throw new HttpError(400, "El link no puede usar otro puerto");
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || /^\[|^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    throw new HttpError(400, "Solo se aceptan links públicos con nombre de dominio");
  }
  return url;
}

/** Follows up to 3 redirects, checking every hop. */
async function fetchPublic(raw: string): Promise<Response> {
  let url = checkRemoteUrl(raw);
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) break;
      url = checkRemoteUrl(new URL(next, url).toString());
      continue;
    }
    return res;
  }
  throw new HttpError(400, "El link redirige demasiadas veces");
}

/** Reads a body, stopping as soon as it goes over `max` bytes. */
export async function readCapped(body: ReadableStream<Uint8Array>, max: number): Promise<Blob> {
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new HttpError(400, `El archivo supera los ${Math.round(max / 1024 / 1024)} MB`);
    }
    parts.push(value);
  }
  return new Blob(parts as BlobPart[]);
}

export const uploadTools = [
  defineTool({
    name: "pedir_subida",
    title: "Pedir un link para subir una imagen o un video",
    description: `Para modelos que pueden mandar el archivo ellos mismos (por ejemplo con curl). Devuelve un link de ${URL_TTL_SEC / 60} minutos para hacer PUT del archivo con el header content-type indicado; los videos de más de 5 MiB van por partes y cada respuesta trae un ETag que hay que mandar en confirmar_subida. Imágenes: JPG, PNG, WebP o GIF hasta 10 MB. Videos: MP4, WebM o MOV hasta 50 MB.`,
    scope: "cebador:escribir",
    input: z.object({
      mime: z.string().max(100).describe("Por ejemplo image/png o video/mp4"),
      bytes: z.number().int().positive().describe("Tamaño exacto del archivo"),
      ancho: z.number().int().positive().optional(),
      alto: z.number().int().positive().optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run(ctx, a) {
      const kind = kindForMime(a.mime);
      if (!kind) throw new HttpError(400, "Ese tipo de archivo no está permitido");
      checkMime(a.mime, kind === "image" ? MIME.adminImage : MIME.adminVideo);
      const max = maxBytesFor(kind);
      if (a.bytes > max) throw new HttpError(400, `El archivo supera los ${Math.round(max / 1024 / 1024)} MB`);
      await assertRoom(ctx.db, a.bytes);
      const id = randomId();
      const key = newKey("media", extForMime(a.mime));
      const { plan, uploadId } = await planUpload(ctx.env, id, key, a.mime, a.bytes, kind === "video");
      await ctx.db.insert(media).values({
        id,
        r2Key: key,
        kind,
        mime: baseMime(a.mime),
        bytes: a.bytes,
        width: a.ancho ?? null,
        height: a.alto ?? null,
        status: "pending",
        uploadId,
        createdBy: ctx.userId,
      });
      if (plan.mode === "single") {
        return jsonOut(
          {
            archivo_id: id,
            modo: "un_archivo",
            metodo: "PUT",
            url: plan.url,
            headers: plan.headers,
            vence_en_minutos: URL_TTL_SEC / 60,
            siguiente: "Después del PUT, llamá a confirmar_subida con este archivo_id.",
          },
          `archivo_admin:${id}`,
        );
      }
      const parts = await Promise.all(
        Array.from({ length: plan.partCount }, async (_, i) => ({
          numero: i + 1,
          url: await presignPart(ctx.env, key, uploadId!, i + 1),
        })),
      );
      return jsonOut(
        {
          archivo_id: id,
          modo: "por_partes",
          metodo: "PUT",
          tamano_parte: plan.partSize,
          partes: parts,
          vence_en_minutos: URL_TTL_SEC / 60,
          siguiente:
            "Mandá cada parte con PUT (todas de tamano_parte bytes salvo la última), guardá el header ETag de cada respuesta y llamá a confirmar_subida con partes: [{ numero, etag }].",
        },
        `archivo_admin:${id}`,
      );
    },
  }),

  defineTool({
    name: "confirmar_subida",
    title: "Confirmar una subida",
    description:
      "Revisa que el archivo llegó entero y lo deja listo para usar en una plantilla (como attachment { type: 'image' | 'video', mediaId }). Si no se confirma, la limpieza diaria lo borra.",
    scope: "cebador:escribir",
    input: z.object({
      archivo_id: z.string().min(1).max(64),
      partes: z
        .array(z.object({ numero: z.number().int().min(1).max(10000), etag: z.string().min(1).max(200) }))
        .max(20)
        .optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run(ctx, a) {
      const m = await ctx.db.query.media.findFirst({ where: eq(media.id, a.archivo_id) });
      if (!m) throw new HttpError(404, "No encontré esa subida");
      if (m.status !== "ready") {
        try {
          const bytes = await finishUpload(
            ctx.env,
            m.r2Key,
            m.uploadId,
            a.partes?.map((p) => ({ partNumber: p.numero, etag: p.etag })),
            maxBytesFor(m.kind as Kind),
          );
          await ctx.db.update(media).set({ status: "ready", bytes, uploadId: null }).where(eq(media.id, m.id));
        } catch (e) {
          if (e instanceof HttpError && e.message.includes("demasiado grande")) {
            await ctx.db.delete(media).where(eq(media.id, m.id));
          }
          throw e;
        }
      }
      return jsonOut(
        { archivo_id: m.id, tipo: m.kind, estado: "listo", usar_como: { type: m.kind, mediaId: m.id } },
        `archivo_admin:${m.id}`,
      );
    },
  }),

  defineTool({
    name: "subir_desde_link",
    title: "Subir una imagen o un video desde un link",
    description:
      "Para modelos de chat que tienen el archivo en internet: Cebador lo descarga de un link https público y lo guarda. Imágenes: JPG, PNG, WebP o GIF hasta 10 MB. Videos: MP4, WebM o MOV hasta 50 MB. Devuelve el id para usar en una plantilla.",
    scope: "cebador:escribir",
    input: z.object({ url: z.string().max(2000) }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    async run(ctx, { url }) {
      let res: Response;
      try {
        res = await fetchPublic(url);
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(400, "No pude descargar ese link");
      }
      if (!res.ok || !res.body) throw new HttpError(400, `El link respondió ${res.status}`);
      const mime = baseMime(res.headers.get("content-type") ?? "");
      const kind = kindForMime(mime);
      if (!kind) throw new HttpError(400, `Ese link no es una imagen o un video permitido (${mime || "sin tipo"})`);
      const max = maxBytesFor(kind);
      const declared = Number(res.headers.get("content-length") ?? "0");
      if (declared > max) {
        await res.body.cancel();
        throw new HttpError(400, `El archivo supera los ${Math.round(max / 1024 / 1024)} MB`);
      }
      const blob = await readCapped(res.body, max);
      await assertRoom(ctx.db, blob.size);
      const id = randomId();
      const key = newKey("media", extForMime(mime));
      await ctx.env.FILES.put(key, blob, { httpMetadata: { contentType: mime } });
      try {
        await ctx.db.insert(media).values({
          id,
          r2Key: key,
          kind,
          mime,
          bytes: blob.size,
          status: "ready",
          createdBy: ctx.userId,
        });
      } catch (e) {
        await deleteObjects(ctx.env, [key]);
        throw e;
      }
      return jsonOut(
        { archivo_id: id, tipo: kind, bytes: blob.size, estado: "listo", usar_como: { type: kind, mediaId: id } },
        `archivo_admin:${id}`,
      );
    },
  }),
];
