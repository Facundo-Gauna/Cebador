const TZ = "America/Argentina/Cordoba";

export function fmtDateTime(d: string | number | Date | null | undefined): string {
  if (!d) return "";
  return new Date(d).toLocaleString("es-AR", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" });
}

export function fmtDate(d: string | number | Date | null | undefined): string {
  if (!d) return "";
  return new Date(d).toLocaleDateString("es-AR", { timeZone: TZ, dateStyle: "medium" });
}

/** YYYY-MM-DD in Argentina time, for <input type="date">. */
export function isoDay(d: string | number | Date): string {
  return new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2).replace(".", ",")} GB`;
}

export function fmtDuration(ms: number | null | undefined): string {
  if (!ms && ms !== 0) return "";
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "hoy", "ayer", "hace 3 días", "hace 2 semanas"… */
export function fmtAgo(d: string | number | Date | null | undefined, now: number = Date.now()): string {
  if (!d) return "";
  const days = Math.floor((now - new Date(d).getTime()) / 86_400_000);
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 14) return `hace ${days} días`;
  if (days < 60) return `hace ${Math.floor(days / 7)} semanas`;
  return `hace ${Math.floor(days / 30)} meses`;
}
