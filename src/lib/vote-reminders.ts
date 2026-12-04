import "server-only";
import { notify } from "./notifications";
import { sendPush } from "./push";
import { MVP_VOTE_HOURS } from "./result";
import { subscriptionState } from "./subscription";
import { todayInBrazil } from "./format";
import type { AdminClient } from "./supabase/admin";
import { isCanceled, type Attendance, type Game, type Group, type Member } from "./types";
import { playedMembers, progressLabel, reminderStage, voters, VOTE_REMINDER_AFTER_HOURS } from "./votes";

type VoteGame = Game & { vote_reminded_at: string | null; vote_last_call_at: string | null };

/**
 * Lembretes da votação do craque e das notas, para quem jogou e ainda não votou:
 * um depois do jogo e outro no último dia. Roda na rotina diária e na de hora em hora.
 * Sem a migração 20261204000000 as marcas não existem e nada é mandado.
 */
export async function voteReminders(admin: AdminClient, now = new Date()): Promise<number> {
  const from = new Date(now.getTime() - MVP_VOTE_HOURS * 3600_000).toISOString();
  const to = new Date(now.getTime() - VOTE_REMINDER_AFTER_HOURS * 3600_000).toISOString();
  const { data: games, error } = await admin
    .from("games")
    .select("*")
    .gt("starts_at", from)
    .lte("starts_at", to)
    .or("vote_reminded_at.is.null,vote_last_call_at.is.null")
    .returns<VoteGame[]>();
  if (error || !games?.length) return 0;

  const today = todayInBrazil();
  let sent = 0;
  for (const game of games) {
    try {
      if (isCanceled(game)) continue;
      const stage = reminderStage(game, now);
      if (!stage) continue;
      const column = stage === "pos-jogo" ? "vote_reminded_at" : "vote_last_call_at";
      // Marca antes de mandar: se duas rotinas rodarem juntas, só uma manda.
      const { data: claimed } = await admin
        .from("games")
        .update({ [column]: now.toISOString() })
        .eq("id", game.id)
        .is(column, null)
        .select("id");
      if (!claimed?.length) continue;

      const [{ data: group }, { data: members }, { data: attendances }, { data: votes }, { data: ratings }] = await Promise.all([
        admin.from("groups").select("*").eq("id", game.group_id).single<Group>(),
        admin.from("members").select("*").eq("group_id", game.group_id).eq("active", true).returns<Member[]>(),
        admin.from("attendances").select("*").eq("game_id", game.id).returns<Attendance[]>(),
        admin.from("game_mvp_votes").select("voter_id").eq("game_id", game.id),
        admin.from("game_ratings").select("rater_id").eq("game_id", game.id),
      ]);
      if (!group || subscriptionState(group.paid_until, today).status === "read_only") continue;
      const eligible = voters(playedMembers(game, attendances ?? [], members ?? [], group.max_players, group.priority_hours));
      const voted = new Set((votes ?? []).map((v) => v.voter_id as string));
      const rated = new Set((ratings ?? []).map((r) => r.rater_id as string));
      const progress = progressLabel(
        eligible.filter((m) => voted.has(m.id)).length,
        eligible.length,
        true,
        "votaram",
      );

      if (stage === "pos-jogo") {
        const missingOf = new Map<string, "tudo" | "craque" | "notas">();
        for (const m of eligible) {
          const v = voted.has(m.id);
          const r = rated.has(m.id);
          if (!v || !r) missingOf.set(m.user_id!, !v && !r ? "tudo" : !v ? "craque" : "notas");
        }
        sent += await sendPush(
          [...missingOf.keys()],
          (userId) => notify.voteReminder(group.id, game.id, group.name, missingOf.get(userId) ?? "tudo", progress),
          admin,
        );
      } else {
        const closesAt = new Date(new Date(game.starts_at).getTime() + MVP_VOTE_HOURS * 3600_000).toISOString();
        const userIds = eligible.filter((m) => !voted.has(m.id)).map((m) => m.user_id!);
        sent += await sendPush(userIds, notify.voteLastCall(group.id, game.id, group.name, closesAt, progress), admin);
      }
    } catch (err) {
      console.error("lembrete da votação falhou", game.id, err);
    }
  }
  return sent;
}
