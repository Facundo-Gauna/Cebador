"use client";

import { useState } from "react";
import { fmtBytes } from "@/lib/format";
import { compressImage } from "@/lib/media-client";
import { LIMITS, parseYoutubeId, type Attachment, type Content } from "@/lib/questions";
import { ADMIN_MEDIA_ENDPOINTS, runUpload } from "@/lib/upload-client";
import { Button, Input, Textarea } from "../../ui";

const MEDIA = "/api/admin/media";

/** Text plus images, uploaded videos or YouTube links, for a section or a question. */
export function ContentEditor({
  value,
  onChange,
  textLabel = "Texto",
}: {
  value: Content | null;
  onChange: (c: Content | null) => void;
  textLabel?: string;
}) {
  const c: Content = value ?? { text: "", attachments: [] };
  const [uploading, setUploading] = useState<{ name: string; progress: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [yt, setYt] = useState("");

  const set = (next: Content) => onChange(!next.text.trim() && next.attachments.length === 0 ? null : next);
  const add = (a: Attachment) => set({ ...c, attachments: [...c.attachments, a] });
  const update = (i: number, a: Attachment) => set({ ...c, attachments: c.attachments.map((x, j) => (j === i ? a : x)) });
  const remove = (i: number) => set({ ...c, attachments: c.attachments.filter((_, j) => j !== i) });
  const move = (i: number, d: -1 | 1) => {
    const xs = [...c.attachments];
    const j = i + d;
    if (j < 0 || j >= xs.length) return;
    [xs[i], xs[j]] = [xs[j], xs[i]];
    set({ ...c, attachments: xs });
  };

  const upload = async (file: File | undefined, kind: "image" | "video") => {
    if (!file) return;
    setError(null);
    try {
      let blob: Blob = file;
      let width: number | null = null;
      let height: number | null = null;
      if (kind === "image") {
        if (file.size > LIMITS.adminImage.maxBytes) throw new Error(`La imagen supera los ${fmtBytes(LIMITS.adminImage.maxBytes)}`);
        const r = await compressImage(file, LIMITS.adminImage.maxSide, 0.85);
        blob = r.blob;
        width = r.width;
        height = r.height;
      } else if (file.size > LIMITS.adminVideoBytes) {
        throw new Error(`El video supera los ${fmtBytes(LIMITS.adminVideoBytes)}. Subilo a YouTube y pegá el link.`);
      }
      setUploading({ name: file.name, progress: 0 });
      const id = await runUpload(
        ADMIN_MEDIA_ENDPOINTS,
        { kind, mime: blob.type || file.type, bytes: blob.size, width, height },
        blob,
        { parts: [] },
        (p) => setUploading({ name: file.name, progress: p }),
      );
      add(kind === "image" ? { type: "image", mediaId: id, alt: "" } : { type: "video", mediaId: id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <label className="mb-1 block text-sm font-medium text-gray-800">{textLabel}</label>
        <Textarea
          rows={3}
          value={c.text}
          onChange={(e) => set({ ...c, text: e.target.value })}
          placeholder="Opcional"
        />
        <p className="mt-1 text-xs text-gray-500">
          **negrita**, *cursiva*, [texto del link](https://…) y listas empezando la línea con “- ” o “1. ”.
        </p>
      </div>
      {c.attachments.length > 0 && (
        <ul className="space-y-2">
          {c.attachments.map((a, i) => (
            <li key={i} className="flex items-start gap-3 rounded-lg border border-cream-200 bg-cream-50 p-2">
              <div className="w-28 shrink-0">
                {a.type === "image" && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`${MEDIA}/${a.mediaId}`} alt="" className="aspect-video w-full rounded object-cover" />
                )}
                {a.type === "video" && <video src={`${MEDIA}/${a.mediaId}`} className="aspect-video w-full rounded bg-black" preload="metadata" />}
                {a.type === "youtube" && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`https://i.ytimg.com/vi/${a.videoId}/mqdefault.jpg`} alt="" className="aspect-video w-full rounded object-cover" />
                )}
              </div>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">{a.type === "image" ? "Imagen" : a.type === "video" ? "Video subido" : "Video de YouTube"}</p>
                {a.type === "image" && (
                  <Input
                    className="mt-1"
                    placeholder="Descripción para lectores de pantalla"
                    value={a.alt}
                    onChange={(e) => update(i, { ...a, alt: e.target.value })}
                  />
                )}
              </div>
              <div className="flex flex-col">
                <button type="button" className="size-8 text-gray-500 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir">
                  ↑
                </button>
                <button
                  type="button"
                  className="size-8 text-gray-500 disabled:opacity-30"
                  disabled={i === c.attachments.length - 1}
                  onClick={() => move(i, 1)}
                  aria-label="Bajar"
                >
                  ↓
                </button>
                <button type="button" className="size-8 text-red-700" onClick={() => remove(i)} aria-label="Quitar">
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {uploading && (
        <div className="text-sm text-gray-600">
          Subiendo {uploading.name}… {Math.round(uploading.progress * 100)}%
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-cream-200">
            <div className="h-full bg-mate-500" style={{ width: `${uploading.progress * 100}%` }} />
          </div>
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      {c.attachments.length < 20 && !uploading && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-cream-300 bg-surface px-3 text-sm text-mate-800 hover:bg-cream-50">
            + Imagen
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => (void upload(e.target.files?.[0], "image"), (e.target.value = ""))} />
          </label>
          <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-cream-300 bg-surface px-3 text-sm text-mate-800 hover:bg-cream-50">
            + Video (hasta {fmtBytes(LIMITS.adminVideoBytes)})
            <input type="file" accept="video/mp4,video/webm,video/quicktime" className="sr-only" onChange={(e) => (void upload(e.target.files?.[0], "video"), (e.target.value = ""))} />
          </label>
          <form
            className="flex min-w-60 flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const id = parseYoutubeId(yt);
              if (!id) return setError("Ese link de YouTube no se reconoce.");
              setError(null);
              setYt("");
              add({ type: "youtube", videoId: id });
            }}
          >
            <Input className="min-h-9 py-1 text-sm" placeholder="Link de YouTube" value={yt} onChange={(e) => setYt(e.target.value)} />
            <Button type="submit" size="sm" variant="outline" disabled={!yt.trim()}>
              Agregar
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
