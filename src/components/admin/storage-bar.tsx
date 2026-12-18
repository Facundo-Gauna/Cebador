"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtBytes } from "@/lib/format";
import { cn } from "../ui";

export type Storage = {
  mediaBytes: number;
  answerBytes: number;
  answerFiles: number;
  usedBytes: number;
  freeLimitBytes: number;
  ratio: number;
  warn: boolean;
};

export function useStorage() {
  const [s, setS] = useState<Storage | null>(null);
  useEffect(() => {
    api<Storage>("/api/admin/storage").then(setS, () => {});
  }, []);
  return s;
}

/** Space used in R2 against the 10 GB of the free plan. Turns amber at 80%. */
export function StorageBar({ storage, detailed }: { storage: Storage | null; detailed?: boolean }) {
  if (!storage) return null;
  const pct = Math.min(100, Math.round(storage.ratio * 100));
  if (!detailed && !storage.warn) return null;
  return (
    <div
      className={cn(
        "mb-5 rounded-xl border p-4 text-sm",
        storage.warn ? "border-amber-300 bg-amber-50 text-amber-900" : "border-cream-200 bg-surface",
      )}
    >
      <div className="mb-2 flex justify-between gap-2">
        <span className="font-medium">
          {storage.warn ? "El espacio para archivos se está llenando" : "Espacio para archivos"}
        </span>
        <span>
          {fmtBytes(storage.usedBytes)} de {fmtBytes(storage.freeLimitBytes)} ({pct}%)
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-cream-200">
        <div className={cn("h-full", storage.warn ? "bg-amber-500" : "bg-mate-500")} style={{ width: `${pct}%` }} />
      </div>
      {detailed && (
        <p className="mt-2 text-gray-600">
          Respuestas de clientes: {fmtBytes(storage.answerBytes)} en {storage.answerFiles} archivos. Imágenes y videos de
          plantillas: {fmtBytes(storage.mediaBytes)}.
        </p>
      )}
      {storage.warn && (
        <p className="mt-2">
          Pasando los 10 GB, Cloudflare empieza a cobrar. Podés borrar los datos de cuestionarios viejos que ya bajaste en PDF.
        </p>
      )}
    </div>
  );
}
