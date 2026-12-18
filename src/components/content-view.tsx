"use client";

import type { Content } from "@/lib/questions";
import { Markdown } from "./markdown";

/**
 * Text and attachments that an admin put on a question or section.
 * `mediaBase` is "/api/portal/media" in the portal and "/api/admin/media" in the panel.
 */
export function ContentView({ content, mediaBase }: { content: Content | null | undefined; mediaBase: string }) {
  if (!content || (!content.text.trim() && content.attachments.length === 0)) return null;
  return (
    <div className="space-y-3">
      <Markdown text={content.text} className="text-gray-700" />
      {content.attachments.map((a, i) => {
        if (a.type === "image")
          return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src={`${mediaBase}/${a.mediaId}`}
              alt={a.alt}
              loading="lazy"
              className="w-full rounded-lg border border-cream-200 bg-cream-50"
            />
          );
        if (a.type === "video")
          return (
            <video
              key={i}
              src={`${mediaBase}/${a.mediaId}`}
              controls
              playsInline
              preload="metadata"
              className="w-full rounded-lg bg-black"
            />
          );
        return (
          <div key={i} className="relative aspect-video overflow-hidden rounded-lg bg-black">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${a.videoId}`}
              title="Video de YouTube"
              allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 size-full"
            />
          </div>
        );
      })}
    </div>
  );
}
