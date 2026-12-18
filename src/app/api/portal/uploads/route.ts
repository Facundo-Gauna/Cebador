import { z } from "zod";
import { answerFiles } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { LIMITS, type QuestionConfig } from "@/lib/questions";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, route } from "@/server/http";
import { assignmentBytes, countFiles } from "@/server/assignments";
import { findQuestion, markStarted, portalContext, requireConsent, requireWritable } from "@/server/portal";
import { extForMime, newKey } from "@/server/storage";
import { baseMime, checkMime, MIME, planUpload } from "@/server/uploads";

const body = z.object({
  questionId: z.string().min(1).max(64),
  mime: z.string().max(100),
  bytes: z.number().int().positive(),
  durationMs: z.number().int().nonnegative().nullable().optional(),
});

const MB = 1024 * 1024;

export const POST = route(async (req) => {
  const env = getEnv();
  const db = getDb(env);
  const ctx = await portalContext(db, env, req);
  requireWritable(ctx);
  await requireConsent(db, ctx.assignment.id);
  const input = await readJson(req, body);
  const q = findQuestion(ctx.snapshot, input.questionId);
  const aId = ctx.assignment.id;
  const durationSec = (input.durationMs ?? 0) / 1000;

  let maxBytes: number;
  if (q.type === "photo") {
    const c = q.config as QuestionConfig<"photo">;
    checkMime(input.mime, MIME.photo);
    maxBytes = LIMITS.photo.maxBytes;
    if ((await countFiles(db, aId, { questionId: q.id })) >= c.maxFiles)
      throw new HttpError(400, `Podés subir hasta ${c.maxFiles} fotos en esta pregunta`);
  } else if (q.type === "audio") {
    const c = q.config as QuestionConfig<"audio">;
    checkMime(input.mime, MIME.audio);
    maxBytes = LIMITS.audio.maxBytes;
    if (durationSec > c.maxDurationSec + 1) throw new HttpError(400, `El audio puede durar hasta ${c.maxDurationSec} segundos`);
    if ((await countFiles(db, aId, { questionId: q.id })) >= c.maxFiles)
      throw new HttpError(400, `Podés subir hasta ${c.maxFiles} audios en esta pregunta`);
  } else if (q.type === "video") {
    const c = q.config as QuestionConfig<"video">;
    checkMime(input.mime, MIME.video);
    maxBytes = LIMITS.video.maxBytes;
    if (durationSec > c.maxDurationSec + 1) throw new HttpError(400, `El video puede durar hasta ${c.maxDurationSec} segundos`);
    if ((await countFiles(db, aId, { questionId: q.id })) >= c.maxFiles)
      throw new HttpError(400, `Podés subir hasta ${c.maxFiles} videos en esta pregunta`);
    if ((await countFiles(db, aId, { kind: "video" })) >= LIMITS.video.maxPerQuestionnaire)
      throw new HttpError(400, `Podés subir hasta ${LIMITS.video.maxPerQuestionnaire} videos en todo el cuestionario`);
  } else {
    throw new HttpError(400, "Esta pregunta no acepta archivos");
  }
  if (input.bytes > maxBytes) throw new HttpError(400, `El archivo supera los ${Math.round(maxBytes / MB)} MB`);
  if ((await assignmentBytes(db, aId)) + input.bytes > LIMITS.questionnaireBytes)
    throw new HttpError(400, "Se llegó al espacio máximo de este cuestionario (100 MB)");

  const id = randomId();
  const key = newKey("answers", extForMime(input.mime));
  const { plan, uploadId } = await planUpload(env, id, key, input.mime, input.bytes, q.type === "video");
  await db.insert(answerFiles).values({
    id,
    assignmentId: aId,
    questionId: q.id,
    r2Key: key,
    kind: q.type,
    mime: baseMime(input.mime),
    bytes: input.bytes,
    durationMs: input.durationMs ?? null,
    status: "pending",
    uploadId,
  });
  await markStarted(db, ctx.assignment);
  return json(plan, { status: 201 });
});
