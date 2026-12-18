import { z } from "zod";
import { media } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { LIMITS } from "@/lib/questions";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, requireAdmin, route } from "@/server/http";
import { extForMime, newKey } from "@/server/storage";
import { baseMime, checkMime, MIME, planUpload } from "@/server/uploads";

const body = z.object({
  kind: z.enum(["image", "video"]),
  mime: z.string().max(100),
  bytes: z.number().int().positive(),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
});

export const POST = route(async (req) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const input = await readJson(req, body);
  const max = input.kind === "image" ? LIMITS.adminImage.maxBytes : LIMITS.adminVideoBytes;
  checkMime(input.mime, input.kind === "image" ? MIME.adminImage : MIME.adminVideo);
  if (input.bytes > max) throw new HttpError(400, `El archivo supera los ${Math.round(max / 1024 / 1024)} MB`);
  const id = randomId();
  const key = newKey("media", extForMime(input.mime));
  const { plan, uploadId } = await planUpload(env, id, key, input.mime, input.bytes, input.kind === "video");
  await getDb(env).insert(media).values({
    id,
    r2Key: key,
    kind: input.kind,
    mime: baseMime(input.mime),
    bytes: input.bytes,
    width: input.width ?? null,
    height: input.height ?? null,
    status: "pending",
    uploadId,
    createdBy: admin.id,
  });
  return json(plan, { status: 201 });
});
