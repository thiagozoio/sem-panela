import "server-only";
import { notFound } from "next/navigation";
import { loadRanking } from "../classificacao/data";
import { sportOf, positionInfo } from "@/lib/sports";
import { accentOf, cardStats, periodTitle, type CardPeriod, type VoteResult } from "@/lib/player-card";
import { teamOfMember } from "./team";

/** Tudo o que o card de um jogador precisa: o jogador, a pelada e os números do período. */
export async function loadCard(groupId: string, memberId: string, period: CardPeriod) {
  const ctx = await loadRanking(groupId);
  const { supabase, group, members, games, championships, fixedNames, today } = ctx;
  const member = members.find((m) => m.id === memberId && !m.guest);
  if (!member) notFound();
  // Sem a migração 20261227000000 a função não existe: craque e nota ficam zerados.
  const { data } = await supabase.rpc("group_vote_results", { p_group_id: group.id });
  const votes = (data ?? null) as VoteResult[] | null;
  const stats = cardStats({ memberId, period, games, votes: votes ?? [], championships, fixedNames, today });
  const { data: fixed } = await supabase
    .from("fixed_teams")
    .select("month, name, member_ids")
    .eq("group_id", group.id)
    .eq("month", `${today.slice(0, 7)}-01`)
    .returns<{ month: string; name: string; member_ids: string[] }[]>();
  const position = positionInfo(sportOf(group.sport), member.position);
  return {
    ...ctx,
    member,
    stats,
    period,
    card: {
      groupName: group.name,
      crestUrl: group.crest_url ?? null,
      accent: accentOf(group.accent_color),
      name: member.name,
      number: member.shirt_number ?? null,
      photoUrl: member.photo_url ?? null,
      position: position?.label ?? null,
      team: teamOfMember(fixed ?? [], member.id),
      since: member.created_at,
      periodTitle: periodTitle(period, today),
      stats,
    },
  };
}

export type CardData = Awaited<ReturnType<typeof loadCard>>["card"];
