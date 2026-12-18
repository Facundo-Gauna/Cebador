import { getEnv } from "@/server/env";
import { isLocalStorage, verifyLocalToken } from "@/server/storage";

/**
 * Local development only: stands in for R2's S3 API when no R2 credentials
 * are configured, using the R2 binding emulated by Wrangler. The token is
 * signed by the Worker and expires in 5 minutes, like a presigned URL.
 */
async function handle(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const env = getEnv();
  if (!isLocalStorage(env)) return new Response("Not found", { status: 404 });
  const { token } = await ctx.params;
  const t = await verifyLocalToken(env, token);
  if (!t) return new Response("Expired", { status: 403 });

  if (req.method === "GET" && t.op === "get") {
    const obj = await env.FILES.get(t.key);
    if (!obj) return new Response("Not found", { status: 404 });
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set("cache-control", "private, max-age=240");
    return new Response(obj.body, { headers });
  }
  if (req.method === "PUT" && t.op === "put") {
    if ((req.headers.get("content-type") ?? "").split(";")[0] !== t.mime) {
      return new Response("Content-Type mismatch", { status: 403 });
    }
    await env.FILES.put(t.key, await req.arrayBuffer(), { httpMetadata: { contentType: t.mime } });
    return new Response(null, { status: 200 });
  }
  if (req.method === "PUT" && t.op === "part" && t.uploadId && t.partNumber) {
    const part = await env.FILES.resumeMultipartUpload(t.key, t.uploadId).uploadPart(t.partNumber, await req.arrayBuffer());
    return new Response(null, { status: 200, headers: { etag: part.etag, "access-control-expose-headers": "ETag" } });
  }
  return new Response("Bad request", { status: 400 });
}

export { handle as GET, handle as PUT };
