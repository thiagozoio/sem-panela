/** Recado do dono do app: regras puras (sem servidor), testadas em __tests__/announcements.test.ts. */

export type Audience = "todos" | "organizadores";

export type Announcement = { id: number; title: string; body: string; created_at: string };

export const AUDIENCE_LABELS: Record<Audience, string> = {
  todos: "Todos os usuários",
  organizadores: "Só organizadores",
};

export const TITLE_MAX = 80;
export const BODY_MAX = 600;

/** Por quantos dias o recado fica no ar (0 = até tirar). */
export const DURATIONS = [
  { days: 3, label: "3 dias" },
  { days: 7, label: "7 dias" },
  { days: 30, label: "30 dias" },
  { days: 0, label: "Até eu tirar" },
] as const;

export function parseAudience(value: unknown): Audience {
  return value === "organizadores" ? "organizadores" : "todos";
}

/** Data de fim do recado, ou null para "até tirar". Só aceita as durações da lista. */
export function endsAt(days: number, now = new Date()): string | null {
  if (!DURATIONS.some((d) => d.days === days) || days === 0) return null;
  return new Date(now.getTime() + days * 86_400_000).toISOString();
}

export type AnnouncementStatus = "no_ar" | "encerrado" | "tirado";

export function announcementStatus(
  a: { ends_at: string | null; archived_at: string | null },
  now = new Date(),
): AnnouncementStatus {
  if (a.archived_at) return "tirado";
  if (a.ends_at && new Date(a.ends_at).getTime() <= now.getTime()) return "encerrado";
  return "no_ar";
}

export type TextPart = { text: string; href?: string };

/** Quebra o texto em pedaços, transformando endereços https:// em links. */
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const re = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const start = m.index ?? 0;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: m[0], href: m[0] });
    last = start + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
