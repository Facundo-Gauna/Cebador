"use client";

import { useRef } from "react";
import { fmtDuration } from "@/lib/format";

/**
 * Audio with its length visible. Recordings made in the browser (WebM) carry no
 * duration, so the native player shows 0:00 until it plays to the end. Seeking far
 * ahead once makes the browser work it out; the stored length is shown beside it too.
 */
export function AudioPlayer({ src, durationMs, className }: { src: string; durationMs?: number | null; className?: string }) {
  const fixed = useRef(false);
  return (
    <div className={className}>
      <audio
        src={src}
        controls
        preload="metadata"
        className="w-full"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) || fixed.current) return;
          fixed.current = true;
          const back = () => {
            el.removeEventListener("timeupdate", back);
            el.currentTime = 0;
          };
          el.addEventListener("timeupdate", back);
          el.currentTime = 1e9;
        }}
      />
      {durationMs ? <span className="sr-only">Dura {fmtDuration(durationMs)}</span> : null}
    </div>
  );
}
