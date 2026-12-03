import type { Team, TeamPlayer } from "./types";

/**
 * Põe o jogador num time já montado: no time escolhido ou, sem escolha (ou nome que não existe),
 * no time com menos gente. Tira antes de qualquer outro time, para não duplicar.
 */
export function addToTeam(teams: Team[], player: TeamPlayer, teamName: string): Team[] {
  const without = removeFromTeams(teams, player.member_id);
  if (without.length === 0) return without;
  let index = without.findIndex((t) => t.name === teamName);
  if (index < 0) {
    index = without.reduce((best, t, i) => (t.players.length < without[best].players.length ? i : best), 0);
  }
  return without.map((t, i) => (i === index ? { ...t, players: [...t.players, player] } : t));
}

export function removeFromTeams(teams: Team[], memberId: string): Team[] {
  return teams.map((t) => ({ ...t, players: t.players.filter((p) => p.member_id !== memberId) }));
}

/**
 * Troca um jogador de time depois do sorteio (o organizador acerta à mão, por exemplo
 * o goleiro no time que ficou sem). Índice inválido ou jogador fora dos times: nada muda.
 */
export function moveToTeam(teams: Team[], memberId: string, index: number): Team[] {
  if (!Number.isInteger(index) || index < 0 || index >= teams.length) return teams;
  const player = teams.flatMap((t) => t.players).find((p) => p.member_id === memberId);
  if (!player) return teams;
  return removeFromTeams(teams, memberId).map((t, i) => (i === index ? { ...t, players: [...t.players, player] } : t));
}
