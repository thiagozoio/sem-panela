import { daysBetween } from "./format";
import type { Member } from "./types";

// Aniversário do jogador: só dia e mês (sem ano, para não expor a idade).

export const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
] as const;

/** Dias em que o card aparece antes do aniversário (a "semana do aniversário"). */
export const BIRTHDAY_DAYS_AHEAD = 6;
/** Dias em que o card continua depois (para quem esqueceu de dar os parabéns). */
export const BIRTHDAY_DAYS_AFTER = 2;

export type Birthday = { day: number; month: number };

function daysInMonth(month: number): number {
  return month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Lê dia e mês do formulário; null quando não informou (ou veio algo inválido). */
export function parseBirthday(dayValue: unknown, monthValue: unknown): Birthday | null {
  const day = Number.parseInt(String(dayValue ?? ""), 10);
  const month = Number.parseInt(String(monthValue ?? ""), 10);
  if (!Number.isInteger(day) || !Number.isInteger(month)) return null;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(month)) return null;
  return { day, month };
}

export function birthdayOf(m: { birth_day?: number | null; birth_month?: number | null }): Birthday | null {
  return parseBirthday(m.birth_day, m.birth_month);
}

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Data (AAAA-MM-DD) do aniversário num ano. Quem nasceu em 29/2 comemora em 28/2 nos outros anos. */
export function birthdayInYear(b: Birthday, year: number): string {
  const day = b.month === 2 && b.day === 29 && !isLeap(year) ? 28 : b.day;
  return `${year}-${String(b.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Quantos dias faltam para o aniversário (0 = hoje, negativo = já passou há poucos dias).
 * Devolve o próximo aniversário, ou o que passou há até BIRTHDAY_DAYS_AFTER dias.
 */
export function daysToBirthday(b: Birthday, today: string): number {
  const year = Number(today.slice(0, 4));
  const options = [year - 1, year, year + 1].map((y) => daysBetween(today, birthdayInYear(b, y)));
  return Math.min(...options.filter((d) => d >= -BIRTHDAY_DAYS_AFTER));
}

export const isBirthdayToday = (b: Birthday | null, today: string) => !!b && daysToBirthday(b, today) === 0;

export type BirthdayEntry = { member: Member; days: number; date: string };

/** Jogadores do grupo na semana do aniversário, do mais próximo (hoje primeiro) ao mais distante. */
export function birthdaysThisWeek(members: Member[], today: string): BirthdayEntry[] {
  const result: BirthdayEntry[] = [];
  for (const member of members) {
    if (!member.active || member.guest) continue;
    const b = birthdayOf(member);
    if (!b) continue;
    const days = daysToBirthday(b, today);
    if (days > BIRTHDAY_DAYS_AHEAD) continue;
    const year = Number(today.slice(0, 4));
    const date = [year - 1, year, year + 1].map((y) => birthdayInYear(b, y)).find((d) => daysBetween(today, d) === days)!;
    result.push({ member, days, date });
  }
  return result.sort((a, b) => Math.abs(a.days) - Math.abs(b.days) || a.days - b.days || a.member.name.localeCompare(b.member.name));
}

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "Hoje", "Amanhã", "Ontem" ou "sábado, 6/12". */
export function birthdayWhen(days: number, date: string): string {
  if (days === 0) return "Hoje";
  if (days === 1) return "Amanhã";
  if (days === -1) return "Ontem";
  const weekday = WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
  const label = `${weekday}, ${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}`;
  return days < 0 ? `Foi ${label}` : label.charAt(0).toUpperCase() + label.slice(1);
}

/** "12 de março". */
export function formatBirthday(b: Birthday): string {
  return `${b.day} de ${MONTHS[b.month - 1]}`;
}

/** Texto pronto para mandar os parabéns no WhatsApp. */
export function congratsMessage(name: string, groupName: string): string {
  return `🎂🎉 Parabéns, ${name}! Feliz aniversário! Muita saúde, muitos gols e muitas peladas pela frente. Abraço da turma da ${groupName}! ⚽`;
}

/** "Ana", "Ana e Beto", "Ana, Beto e Caio". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}
