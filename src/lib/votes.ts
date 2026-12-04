import { splitList } from "./attendance";
import { MVP_VOTE_HOURS } from "./result";
import type { Attendance, Game, Member } from "./types";

// Incentivo para votar no craque e dar notas: quem jogou e quantos já votaram, e quando
// sai cada lembrete no celular.

/** Quem jogou: os times do jogo (se teve sorteio) ou a lista de confirmados. */
export function playedMembers(
  game: Pick<Game, "teams" | "starts_at">,
  attendances: Attendance[],
  members: Member[],
  maxPlayers: number,
  priorityHours: number,
): Member[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  const going = new Set(attendances.filter((a) => a.going).map((a) => a.member_id));
  return game.teams
    ? game.teams.flatMap((t) => t.players.map((p) => byId.get(p.member_id))).filter((m): m is Member => !!m && going.has(m.id))
    : splitList(attendances, members, maxPlayers, game.starts_at, priorityHours).confirmed.map((e) => e.member);
}

/** Quem pode votar: jogou e tem conta no app (convidado sem conta não vota). */
export function voters(played: Member[]): Member[] {
  return played.filter((m) => !!m.user_id);
}

/** "8 de 14 já votaram". Sem ninguém: "Ninguém votou ainda (14 podem votar)". */
export function progressLabel(done: number, total: number, open: boolean, verb: "votaram" | "deram notas"): string {
  const count = Math.min(done, total);
  if (!open) return `${count} de ${total} ${verb}.`;
  if (count === 0) return verb === "votaram" ? `Ninguém votou ainda. ${total} podem votar.` : `Ninguém deu nota ainda. ${total} podem dar.`;
  if (count >= total) return verb === "votaram" ? "Todo mundo já votou! 🎉" : "Todo mundo já deu nota! 🎉";
  return `${count} de ${total} já ${verb}.`;
}

/** Lembrete logo depois do jogo: a partir de 2 horas do início. */
export const VOTE_REMINDER_AFTER_HOURS = 2;
/** Última chamada: quando falta menos de 1 dia para fechar (e pelo menos 1 hora). */
export const LAST_CALL_HOURS = 24;

export type ReminderStage = "pos-jogo" | "ultima-chamada" | null;

/**
 * Que lembrete o jogo merece agora. Cada um sai uma vez só (as marcas ficam no jogo).
 * Pós-jogo: das 2 horas depois do início até faltar 1 dia para fechar a votação.
 * Última chamada: no último dia, até 1 hora antes de fechar. Se a rotina só passar
 * no último dia, sai só a última chamada.
 */
export function reminderStage(
  game: { starts_at: string; vote_reminded_at?: string | null; vote_last_call_at?: string | null },
  now = new Date(),
): ReminderStage {
  const start = new Date(game.starts_at).getTime();
  const close = start + MVP_VOTE_HOURS * 3600_000;
  const t = now.getTime();
  if (t < start + VOTE_REMINDER_AFTER_HOURS * 3600_000 || t >= close - 3600_000) return null;
  if (t < close - LAST_CALL_HOURS * 3600_000) return game.vote_reminded_at ? null : "pos-jogo";
  return game.vote_last_call_at ? null : "ultima-chamada";
}
