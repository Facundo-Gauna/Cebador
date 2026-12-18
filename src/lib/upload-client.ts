"use client";

import { createStore, del, entries, set } from "idb-keyval";
import { api, ApiError } from "./api";

type Plan =
  | { mode: "single"; id: string; url: string; headers: Record<string, string> }
  | { mode: "multipart"; id: string; partSize: number; partCount: number };

type Part = { partNumber: number; etag: string };

/** PUT with upload progress (fetch has no upload progress events). Resolves with the ETag. */
function put(url: string, body: Blob, headers: Record<string, string>, onProgress: (loaded: number) => void) {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve(xhr.getResponseHeader("etag") ?? "")
        : reject(new ApiError(xhr.status, "La subida falló"));
    xhr.onerror = () => reject(new ApiError(0, "Se cortó la conexión"));
    xhr.ontimeout = () => reject(new ApiError(0, "Se cortó la conexión"));
    xhr.send(body);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function retry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      // Errors the server meant (4xx except timeouts and expired URLs) are not retried.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && ![403, 408, 429].includes(e.status)) throw e;
      await sleep(1000 * 2 ** i);
    }
  }
  throw last;
}

export type Endpoints = {
  create: string;
  parts: (id: string) => string;
  complete: (id: string) => string;
};

export const PORTAL_ENDPOINTS: Endpoints = {
  create: "/api/portal/uploads",
  parts: (id) => `/api/portal/uploads/${id}/parts`,
  complete: (id) => `/api/portal/uploads/${id}/complete`,
};

export const ADMIN_MEDIA_ENDPOINTS: Endpoints = {
  create: "/api/admin/media",
  parts: (id) => `/api/admin/media/${id}/parts`,
  complete: (id) => `/api/admin/media/${id}/complete`,
};

/** State saved between steps so an upload can continue after a reload. */
export type UploadState = {
  serverId?: string;
  mode?: "single" | "multipart";
  url?: string;
  headers?: Record<string, string>;
  partSize?: number;
  partCount?: number;
  parts: Part[];
};

/**
 * Uploads a blob straight to storage: asks the Worker for a signed URL (or
 * multipart plan), PUTs the bytes and confirms. `save` is called after each
 * step so the caller can persist progress.
 */
export async function runUpload(
  ep: Endpoints,
  createBody: Record<string, unknown>,
  blob: Blob,
  state: UploadState,
  onProgress: (fraction: number) => void,
  save: (s: UploadState) => Promise<void> = async () => {},
): Promise<string> {
  if (!state.serverId) {
    const plan = await retry(() => api<Plan>(ep.create, { body: createBody }));
    state.serverId = plan.id;
    state.mode = plan.mode;
    state.parts = [];
    if (plan.mode === "single") {
      state.url = plan.url;
      state.headers = plan.headers;
    } else {
      state.partSize = plan.partSize;
      state.partCount = plan.partCount;
    }
    await save(state);
  }
  const id = state.serverId!;

  if (state.mode === "single") {
    await retry(() => put(state.url!, blob, state.headers ?? {}, (l) => onProgress(l / blob.size)));
    onProgress(1);
    await retry(() => api(ep.complete(id), { body: {} }));
    return id;
  }

  const partSize = state.partSize!;
  const total = state.partCount!;
  const done = new Map(state.parts.map((p) => [p.partNumber, p.etag]));
  const doneBytes = () => [...done.keys()].reduce((s, n) => s + Math.min(partSize, blob.size - (n - 1) * partSize), 0);
  onProgress(doneBytes() / blob.size);
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter((n) => !done.has(n));
  for (let i = 0; i < missing.length; i += 5) {
    const batch = missing.slice(i, i + 5);
    // Part URLs last 5 minutes, so they are requested a few at a time.
    const { parts } = await retry(() =>
      api<{ parts: { partNumber: number; url: string }[] }>(ep.parts(id), { body: { partNumbers: batch } }),
    );
    for (const p of parts) {
      const start = (p.partNumber - 1) * partSize;
      const chunk = blob.slice(start, Math.min(blob.size, start + partSize));
      const base = doneBytes();
      const etag = await retry(() => put(p.url, chunk, {}, (l) => onProgress((base + l) / blob.size)));
      if (!etag) throw new ApiError(0, "El almacenamiento no devolvió la marca de la parte (revisá el CORS del bucket)");
      done.set(p.partNumber, etag);
      state.parts = [...done].map(([partNumber, e]) => ({ partNumber, etag: e }));
      await save(state);
    }
  }
  await retry(() => api(ep.complete(id), { body: { parts: state.parts } }));
  onProgress(1);
  return id;
}

/* ------------------------------------------------------------------ */
/* Persistent queue for the client portal                             */
/* ------------------------------------------------------------------ */

export type QueueItem = {
  localId: string;
  /** Last 4 characters of the code, to keep uploads of different questionnaires apart. */
  owner: string;
  questionId: string;
  kind: "audio" | "photo" | "video";
  mime: string;
  bytes: number;
  durationMs: number | null;
  blob: Blob;
  state: UploadState;
  status: "queued" | "uploading" | "error";
  error?: string;
  progress: number;
  createdAt: number;
};

let store: ReturnType<typeof createStore> | null = null;
const getStore = () => (store ??= createStore("cebador", "uploads"));

type Listener = () => void;

/**
 * Upload queue saved in IndexedDB: files that were not uploaded yet stay on
 * the phone and continue when the client comes back to the tab, even after
 * closing it. One file uploads at a time to go easy on slow connections.
 */
/** crypto.randomUUID only exists on https or localhost; a phone on the local network uses plain http. */
function localId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export class UploadQueue {
  private items = new Map<string, QueueItem>();
  private listeners = new Set<Listener>();
  private running = false;
  private snapshot: QueueItem[] = [];
  private onUploaded: (item: QueueItem, serverId: string) => void = () => {};

  constructor(private owner: string) {}

  /** Called after each file finishes uploading. */
  setOnUploaded(fn: (item: QueueItem, serverId: string) => void) {
    this.onUploaded = fn;
  }

  async load() {
    try {
      for (const [, item] of await entries<string, QueueItem>(getStore())) {
        if (item.owner === this.owner) this.items.set(item.localId, { ...item, status: "queued", progress: item.progress ?? 0 });
      }
    } catch {
      // IndexedDB not available (private mode): the queue works in memory only.
    }
    this.emit();
    void this.run();
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  getSnapshot = () => this.snapshot;

  private emit() {
    this.snapshot = [...this.items.values()].sort((a, b) => a.createdAt - b.createdAt);
    this.listeners.forEach((l) => l());
  }

  private async persist(item: QueueItem) {
    try {
      await set(item.localId, item, getStore());
    } catch {
      /* memory only */
    }
  }

  async add(input: Pick<QueueItem, "questionId" | "kind" | "mime" | "bytes" | "durationMs" | "blob">) {
    const item: QueueItem = {
      ...input,
      localId: localId(),
      owner: this.owner,
      state: { parts: [] },
      status: "queued",
      progress: 0,
      createdAt: Date.now(),
    };
    this.items.set(item.localId, item);
    await this.persist(item);
    this.emit();
    void this.run();
  }

  async remove(localId: string) {
    this.items.delete(localId);
    try {
      await del(localId, getStore());
    } catch {
      /* ignore */
    }
    this.emit();
  }

  retryAll() {
    for (const it of this.items.values()) if (it.status === "error") it.status = "queued";
    this.emit();
    void this.run();
  }

  async run() {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const next = [...this.items.values()].find((i) => i.status === "queued");
        if (!next) break;
        if (typeof navigator !== "undefined" && !navigator.onLine) break;
        next.status = "uploading";
        this.emit();
        try {
          const serverId = await runUpload(
            PORTAL_ENDPOINTS,
            { questionId: next.questionId, mime: next.mime, bytes: next.bytes, durationMs: next.durationMs },
            next.blob,
            next.state,
            (f) => {
              next.progress = f;
              this.emit();
            },
            async (s) => {
              next.state = s;
              await this.persist(next);
            },
          );
          await this.remove(next.localId);
          this.onUploaded(next, serverId);
        } catch (e) {
          const err = e as ApiError;
          // A signed URL that expired: start that file again from scratch.
          if (err.status === 403 && next.state.mode === "single") {
            next.state = { parts: [] };
          }
          next.status = "error";
          next.error = err.message || "La subida falló";
          await this.persist(next);
          this.emit();
          // A 4xx from our API (limits, questionnaire sent) won't fix itself.
          if (err.status >= 400 && err.status < 500 && err.status !== 403) continue;
          break;
        }
      }
    } finally {
      this.running = false;
    }
  }
}
