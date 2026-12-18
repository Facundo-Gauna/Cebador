"use client";

import { LIMITS } from "./questions";

/** Converts a photo to WebP (JPEG where the browser can't encode WebP), longest side 2048 px. */
export async function compressImage(
  file: Blob,
  maxSide: number = LIMITS.photo.maxSide,
  quality: number = LIMITS.photo.quality,
): Promise<{ blob: Blob; width: number; height: number }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("No pude abrir esa imagen. Probá con otra foto.");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  let blob = await toBlob("image/webp");
  if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg");
  if (!blob) throw new Error("No pude comprimir la imagen.");
  return { blob, width, height };
}

function firstSupported(types: string[]): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return types.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

/** Opus in WebM where supported (Chrome, Firefox), AAC in MP4 on Safari. */
export function pickAudioMime(): string | null {
  return firstSupported([
    "audio/webm;codecs=opus",
    "audio/ogg;codecs=opus",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/aac",
    "audio/webm",
  ]);
}

export function pickVideoMime(): string | null {
  return firstSupported([
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/mp4",
    "video/webm",
  ]);
}

/** Reads the duration of an audio or video file in milliseconds. */
export function mediaDuration(blob: Blob, kind: "audio" | "video"): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement(kind);
    const url = URL.createObjectURL(blob);
    const done = (v: number | null) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    const timer = setTimeout(() => done(null), 8000);
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration)) {
        clearTimeout(timer);
        done(Math.round(el.duration * 1000));
      } else {
        // WebM from MediaRecorder reports Infinity until it is seeked to the end.
        el.currentTime = 1e9;
        el.ontimeupdate = () => {
          el.ontimeupdate = null;
          clearTimeout(timer);
          done(Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : null);
        };
      }
    };
    el.onerror = () => {
      clearTimeout(timer);
      done(null);
    };
    el.src = url;
  });
}

export type Recording = { blob: Blob; mime: string; durationMs: number };

/**
 * Records audio or video with MediaRecorder. Audio at 32 kbps mono, video at
 * 720p and about 1.5 Mbps. Stops by itself at maxSec.
 */
export class Recorder {
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  stream: MediaStream | null = null;

  constructor(
    private kind: "audio" | "video",
    private maxSec: number,
    private onStop: (r: Recording) => void,
  ) {}

  static supported(kind: "audio" | "video") {
    return (
      typeof navigator !== "undefined" &&
      !!navigator.mediaDevices?.getUserMedia &&
      (kind === "audio" ? pickAudioMime() : pickVideoMime()) !== null
    );
  }

  async start(): Promise<MediaStream> {
    const mime = (this.kind === "audio" ? pickAudioMime() : pickVideoMime())!;
    this.stream = await navigator.mediaDevices.getUserMedia(
      this.kind === "audio"
        ? { audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }
        : {
            audio: { channelCount: 1 },
            video: {
              width: { ideal: LIMITS.video.width },
              height: { ideal: LIMITS.video.height },
              facingMode: "environment",
              frameRate: { ideal: 30, max: 30 },
            },
          },
    );
    this.chunks = [];
    this.rec = new MediaRecorder(
      this.stream,
      this.kind === "audio"
        ? { mimeType: mime, audioBitsPerSecond: LIMITS.audio.bitrate }
        : { mimeType: mime, videoBitsPerSecond: LIMITS.video.bitrate, audioBitsPerSecond: 64_000 },
    );
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.onstop = () => {
      const durationMs = Date.now() - this.startedAt;
      this.stream?.getTracks().forEach((t) => t.stop());
      const type = (this.rec?.mimeType || mime).split(";")[0];
      this.onStop({ blob: new Blob(this.chunks, { type }), mime: type, durationMs });
    };
    this.rec.start(1000);
    this.startedAt = Date.now();
    this.timer = setTimeout(() => this.stop(), this.maxSec * 1000);
    return this.stream;
  }

  elapsedMs() {
    return this.startedAt ? Date.now() - this.startedAt : 0;
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    if (this.rec && this.rec.state !== "inactive") this.rec.stop();
  }

  cancel() {
    if (this.timer) clearTimeout(this.timer);
    if (this.rec) {
      this.rec.onstop = null;
      if (this.rec.state !== "inactive") this.rec.stop();
    }
    this.stream?.getTracks().forEach((t) => t.stop());
  }
}

export function micErrorMessage(e: unknown): string {
  const name = (e as Error)?.name;
  if (name === "NotAllowedError" || name === "SecurityError")
    return "No hay permiso para usar el micrófono o la cámara. Podés habilitarlo en el navegador o subir un archivo grabado con otra app.";
  if (name === "NotFoundError") return "No encontré un micrófono o una cámara en este equipo.";
  return "No se pudo empezar a grabar. Probá subir un archivo grabado con otra app.";
}
