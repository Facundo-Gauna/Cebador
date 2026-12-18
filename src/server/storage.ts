import { AwsClient } from "aws4fetch";
import { appUrl, type Env } from "./env";
import { signToken, verifyToken } from "./signed";

/**
 * R2 access.
 *
 * The Worker never receives client files in production: it signs short-lived
 * URLs (5 minutes) and the browser uploads or downloads directly from R2
 * through its S3 compatible API. Reads, deletes and multipart bookkeeping use
 * the R2 binding directly.
 *
 * Without R2 S3 credentials (local development with Wrangler/Miniflare) the
 * signed URLs point to /api/local-files/*, which reads and writes the local
 * R2 emulation through the binding.
 */

export const URL_TTL_SEC = 5 * 60;

export function isLocalStorage(env: Env): boolean {
  return !(env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_ACCOUNT_ID);
}

function s3(env: Env) {
  return new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID!,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
    service: "s3",
    region: "auto",
  });
}

function objectUrl(env: Env, key: string): URL {
  const bucket = env.R2_BUCKET_NAME || "cebador-archivos";
  return new URL(
    `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${bucket}/${key.split("/").map((part) => encodeURIComponent(part)).join("/")}`,
  );
}

type LocalToken = {
  op: "put" | "part" | "get";
  key: string;
  mime?: string;
  uploadId?: string;
  partNumber?: number;
  exp: number;
};

async function localUrl(env: Env, t: Omit<LocalToken, "exp">): Promise<string> {
  const token = await signToken({ ...t, exp: Date.now() + URL_TTL_SEC * 1000 }, env.SESSION_SIGNING_KEY);
  return `${appUrl(env)}/api/local-files/${token}`;
}

export function verifyLocalToken(env: Env, token: string) {
  return verifyToken<LocalToken>(token, env.SESSION_SIGNING_KEY);
}

/** URL the browser PUTs the whole file to. The Content-Type header must match. */
export async function presignPut(env: Env, key: string, mime: string): Promise<string> {
  if (isLocalStorage(env)) return localUrl(env, { op: "put", key, mime });
  const url = objectUrl(env, key);
  url.searchParams.set("X-Amz-Expires", String(URL_TTL_SEC));
  const signed = await s3(env).sign(
    new Request(url, { method: "PUT", headers: { "content-type": mime } }),
    { aws: { signQuery: true } },
  );
  return signed.url;
}

/** URL to download or display an object for a few minutes. */
export async function presignGet(
  env: Env,
  key: string,
  opts: { filename?: string } = {},
): Promise<string> {
  if (isLocalStorage(env)) return localUrl(env, { op: "get", key });
  const url = objectUrl(env, key);
  url.searchParams.set("X-Amz-Expires", String(URL_TTL_SEC));
  if (opts.filename) {
    url.searchParams.set(
      "response-content-disposition",
      `attachment; filename="${opts.filename.replace(/[^\w.\-]/g, "_")}"`,
    );
  }
  const signed = await s3(env).sign(new Request(url, { method: "GET" }), { aws: { signQuery: true } });
  return signed.url;
}

export async function createMultipart(env: Env, key: string, mime: string): Promise<string> {
  const mpu = await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: mime } });
  return mpu.uploadId;
}

/** URL the browser PUTs one part to. The response's ETag header must be sent back on complete. */
export async function presignPart(
  env: Env,
  key: string,
  uploadId: string,
  partNumber: number,
): Promise<string> {
  if (isLocalStorage(env)) return localUrl(env, { op: "part", key, uploadId, partNumber });
  const url = objectUrl(env, key);
  url.searchParams.set("partNumber", String(partNumber));
  url.searchParams.set("uploadId", uploadId);
  url.searchParams.set("X-Amz-Expires", String(URL_TTL_SEC));
  const signed = await s3(env).sign(new Request(url, { method: "PUT" }), { aws: { signQuery: true } });
  return signed.url;
}

export async function completeMultipart(
  env: Env,
  key: string,
  uploadId: string,
  parts: { partNumber: number; etag: string }[],
): Promise<void> {
  const mpu = env.FILES.resumeMultipartUpload(key, uploadId);
  await mpu.complete(
    [...parts]
      .sort((a, b) => a.partNumber - b.partNumber)
      .map((p) => ({ partNumber: p.partNumber, etag: p.etag.replace(/"/g, "") })),
  );
}

export async function abortMultipart(env: Env, key: string, uploadId: string): Promise<void> {
  try {
    await env.FILES.resumeMultipartUpload(key, uploadId).abort();
  } catch {
    // Already completed or aborted.
  }
}

export async function headObject(env: Env, key: string) {
  return env.FILES.head(key);
}

export async function deleteObjects(env: Env, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    if (chunk.length) await env.FILES.delete(chunk);
  }
}

/** Random key, never derived from client names. */
export function newKey(prefix: "media" | "answers", ext: string): string {
  const id = crypto.randomUUID();
  return `${prefix}/${id.slice(0, 2)}/${id}${ext}`;
}

export function extForMime(mime: string): string {
  const m = mime.split(";")[0].trim().toLowerCase();
  const map: Record<string, string> = {
    "image/webp": ".webp",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/mp4": ".m4a",
    "audio/aac": ".aac",
    "audio/mpeg": ".mp3",
    "audio/wav": ".wav",
    "audio/x-m4a": ".m4a",
    "video/webm": ".webm",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
  };
  return map[m] ?? "";
}
