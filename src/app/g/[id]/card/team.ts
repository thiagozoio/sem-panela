/** Time fixo do mês em que o jogador está ("Time Amarelo"), se houver. */
export function teamOfMember(teams: { name: string; member_ids: string[] }[], memberId: string): string | null {
  return teams.find((t) => t.member_ids?.includes(memberId))?.name ?? null;
}
