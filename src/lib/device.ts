/**
 * Aparelho e navegador de cada conta, para o painel /admin. Guardamos só o tipo
 * (ex.: "iPhone · Safari · instalado"), nunca o texto completo do navegador.
 */
export const DEVICE_MODES = ["site", "instalado", "app_android"] as const;
export type DeviceMode = (typeof DEVICE_MODES)[number];

export const MODE_LABELS: Record<DeviceMode, string> = {
  site: "Site no navegador",
  instalado: "Instalado na tela de início",
  app_android: "App da Google Play",
};

export type DeviceInfo = { os: string; browser: string };

/** Lê o "user agent" do navegador. touchMac = iPad novo, que se apresenta como Mac. */
export function parseUserAgent(ua: string, touchMac = false): DeviceInfo {
  return { os: osOf(ua, touchMac), browser: browserOf(ua) };
}

function osOf(ua: string, touchMac: boolean): string {
  if (/iPhone|iPod/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua) || (touchMac && /Macintosh/i.test(ua))) return "iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Windows/i.test(ua)) return "Windows";
  if (/Macintosh|Mac OS X/i.test(ua)) return "Mac";
  if (/CrOS/i.test(ua)) return "Chromebook";
  if (/Linux/i.test(ua)) return "Linux";
  return "Outro";
}

function browserOf(ua: string): string {
  // Navegadores de dentro de outros apps primeiro: eles também dizem "Safari" ou "Chrome".
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "Facebook";
  if (/WhatsApp/i.test(ua)) return "WhatsApp";
  if (/SamsungBrowser/i.test(ua)) return "Samsung Internet";
  if (/EdgiOS|EdgA|Edg\//i.test(ua)) return "Edge";
  if (/OPiOS|OPR\/|Opera/i.test(ua)) return "Opera";
  if (/FxiOS|Firefox\//i.test(ua)) return "Firefox";
  if (/CriOS|Chrome\/|Chromium\//i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua) || /iPhone|iPad|iPod/i.test(ua)) return "Safari";
  return "Outro";
}

export type DeviceRow = {
  user_id: string;
  name: string;
  groups: string;
  os: string;
  browser: string;
  mode: DeviceMode;
  first_seen_at: string;
  last_seen_at: string;
  from_admin: boolean;
};

export type Tally = { label: string; users: number }[];

/** Quantas pessoas usam cada sistema, navegador e jeito de abrir (uma pessoa pode estar em mais de um). */
export function summarizeDevices(rows: DeviceRow[]) {
  const count = (key: (r: DeviceRow) => string): Tally => {
    const users = new Map<string, Set<string>>();
    for (const r of rows) {
      const k = key(r);
      if (!users.has(k)) users.set(k, new Set());
      users.get(k)!.add(r.user_id);
    }
    return [...users]
      .map(([label, set]) => ({ label, users: set.size }))
      .sort((a, b) => b.users - a.users || a.label.localeCompare(b.label));
  };
  return {
    people: new Set(rows.map((r) => r.user_id)).size,
    os: count((r) => r.os),
    browser: count((r) => r.browser),
    mode: count((r) => MODE_LABELS[r.mode] ?? r.mode),
  };
}

/** Uma linha por pessoa, com o aparelho mais recente primeiro. */
export function devicesByPerson(rows: DeviceRow[]) {
  const people = new Map<string, { user_id: string; name: string; groups: string; last: string; devices: DeviceRow[] }>();
  for (const r of rows) {
    let p = people.get(r.user_id);
    if (!p) people.set(r.user_id, (p = { user_id: r.user_id, name: r.name, groups: r.groups, last: r.last_seen_at, devices: [] }));
    p.devices.push(r);
    if (r.last_seen_at > p.last) p.last = r.last_seen_at;
  }
  for (const p of people.values()) p.devices.sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at));
  return [...people.values()].sort((a, b) => b.last.localeCompare(a.last));
}

export function deviceLabel(r: Pick<DeviceRow, "os" | "browser" | "mode">) {
  const mode = r.mode === "site" ? "site" : r.mode === "instalado" ? "instalado" : "app Google Play";
  return `${r.os} · ${r.browser} · ${mode}`;
}
