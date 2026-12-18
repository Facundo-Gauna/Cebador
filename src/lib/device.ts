export type DeviceInfo = { browser: string; os: string; type: "celular" | "tablet" | "computadora" };

/** Small user agent parser: only browser, operating system and device type. */
export function parseDevice(ua: string | null | undefined): DeviceInfo {
  const s = ua ?? "";
  let os = "Desconocido";
  if (/iPhone/.test(s)) os = `iOS ${version(s, /OS (\d+)[_.](\d+)/)}`.trim();
  else if (/iPad/.test(s)) os = `iPadOS ${version(s, /OS (\d+)[_.](\d+)/)}`.trim();
  else if (/Android/.test(s)) os = `Android ${version(s, /Android (\d+(?:\.\d+)?)/)}`.trim();
  else if (/Windows NT/.test(s)) os = "Windows";
  else if (/CrOS/.test(s)) os = "ChromeOS";
  else if (/Mac OS X|Macintosh/.test(s)) os = "macOS";
  else if (/Linux/.test(s)) os = "Linux";

  let browser = "Desconocido";
  if (/EdgiOS|Edg\//.test(s)) browser = `Edge ${version(s, /Edg(?:iOS)?\/(\d+)/)}`;
  else if (/SamsungBrowser/.test(s)) browser = `Samsung Internet ${version(s, /SamsungBrowser\/(\d+)/)}`;
  else if (/OPR\/|Opera/.test(s)) browser = `Opera ${version(s, /OPR\/(\d+)/)}`;
  else if (/FxiOS|Firefox\//.test(s)) browser = `Firefox ${version(s, /(?:FxiOS|Firefox)\/(\d+)/)}`;
  else if (/CriOS|Chrome\//.test(s)) browser = `Chrome ${version(s, /(?:CriOS|Chrome)\/(\d+)/)}`;
  else if (/Safari\//.test(s)) browser = `Safari ${version(s, /Version\/(\d+(?:\.\d+)?)/)}`;
  browser = browser.trim();

  const type = /iPad|Tablet/.test(s) || (/Android/.test(s) && !/Mobile/.test(s))
    ? "tablet"
    : /Mobi|iPhone|Android/.test(s)
      ? "celular"
      : "computadora";
  return { browser, os, type };
}

function version(s: string, re: RegExp): string {
  const m = s.match(re);
  if (!m) return "";
  return m.slice(1).filter(Boolean).join(".");
}

export function describeDevice(d: DeviceInfo | null | undefined): string {
  if (!d) return "Dispositivo desconocido";
  return `${d.type[0].toUpperCase()}${d.type.slice(1)} · ${d.os} · ${d.browser}`;
}
