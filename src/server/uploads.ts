import { z } from "zod";
import { LIMITS } from "@/lib/questions";
import type { Env } from "./env";
import { HttpError } from "./http";
import {
  completeMultipart,
  createMultipart,
  deleteObjects,
  headObject,
  presignPart,
  presignPut,
} from "./storage";

export const MIME = {
  photo: ["image/webp", "image/jpeg", "image/png"],
  audio: ["audio/webm", "audio/ogg", "audio/mp4", "audio/aac", "audio/mpeg", "audio/x-m4a", "audio/wav"],
  video: ["video/webm", "video/mp4", "video/quicktime"],
  adminImage: ["image/webp", "image/jpeg", "image/png", "image/gif"],
  adminVideo: ["video/mp4", "video/webm", "video/quicktime"],
} as const;

export function baseMime(mime: string): string {
  return mime.split(";")[0].trim().toLowerCase();
}

export function checkMime(mime: string, allowed: readonly string[]) {
  if (!allowed.includes(baseMime(mime))) throw new HttpError(400, "Ese tipo de archivo no está permitido");
}

export type UploadPlan =
  | { mode: "single"; id: string; url: string; headers: Record<string, string> }
  | { mode: "multipart"; id: string; partSize: number; partCount: number };

/** Large files (videos) go in 5 MiB parts so a dropped connection can resume. */
export async function planUpload(
  env: Env,
  id: string,
  key: string,
  mime: string,
  bytes: number,
  multipart: boolean,
): Promise<{ plan: UploadPlan; uploadId: string | null }> {
  if (multipart && bytes > LIMITS.partSize) {
    const uploadId = await createMultipart(env, key, baseMime(mime));
    return {
      uploadId,
      plan: { mode: "multipart", id, partSize: LIMITS.partSize, partCount: Math.ceil(bytes / LIMITS.partSize) },
    };
  }
  return {
    uploadId: null,
    plan: {
      mode: "single",
      id,
      url: await presignPut(env, key, baseMime(mime)),
      headers: { "content-type": baseMime(mime) },
    },
  };
}

export const partsRequestSchema = z.object({
  partNumbers: z.array(z.number().int().min(1).max(10000)).min(1).max(20),
});

export async function signParts(env: Env, key: string, uploadId: string | null, partNumbers: number[]) {
  if (!uploadId) throw new HttpError(400, "Esta subida no es por partes");
  return Promise.all(
    partNumbers.map(async (n) => ({ partNumber: n, url: await presignPart(env, key, uploadId, n) })),
  );
}

export const completeSchema = z.object({
  parts: z
    .array(z.object({ partNumber: z.number().int().min(1), etag: z.string().min(1).max(200) }))
    .max(10000)
    .optional(),
});

/**
 * Finishes an upload and verifies the stored object. Returns the real size.
 * If the object is missing or too big it is deleted and an error is thrown.
 */
export async function finishUpload(
  env: Env,
  key: string,
  uploadId: string | null,
  parts: { partNumber: number; etag: string }[] | undefined,
  maxBytes: number,
): Promise<number> {
  if (uploadId) {
    if (!parts?.length) throw new HttpError(400, "Faltan las partes del archivo");
    try {
      await completeMultipart(env, key, uploadId, parts);
    } catch (e) {
      console.error(e);
      throw new HttpError(400, "No se pudo terminar de subir el archivo. Probá de nuevo.");
    }
  }
  const head = await headObject(env, key);
  if (!head) throw new HttpError(400, "El archivo no llegó. Probá de nuevo.");
  if (head.size > maxBytes) {
    await deleteObjects(env, [key]);
    throw new HttpError(400, "El archivo es demasiado grande");
  }
  return head.size;
}
