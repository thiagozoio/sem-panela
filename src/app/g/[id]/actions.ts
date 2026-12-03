"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getGroupContext } from "@/lib/groups";
import { createClient } from "@/lib/supabase/server";
import { splitList } from "@/lib/attendance";
import { drawTeams } from "@/lib/draw";
import { apartPairs } from "@/lib/apart";
import { guestTeams, teamsFromFixed, toDrawPlayer, withGuestTeams } from "@/lib/fixed-teams";
import { addToTeam, moveToTeam, removeFromTeams } from "@/lib/guest-team";
import { addMonths, monthOf, parseMoney } from "@/lib/format";
import { ALL_POSITIONS, positionOf, sportOf } from "@/lib/sports";
import { brazilDateTime, cleanOpponent, opponentOf, opponentTeams } from "@/lib/matches";
import {
  decidedByOf,
  finalGameIds,
  finalTeamIds,
  rankingOf,
  seasonChampionships,
  standings,
  tableGames,
  turnsOf,
  withoutGuests,
  type Championship,
  type ResultGame,
} from "@/lib/standings";
import { siteUrl } from "@/lib/site";
import { notifyCancel, notifyGroup, notifyPending, notifyPromotions, notifyTeamsDrawn } from "@/lib/push-events";
import { applyLiveGoal, liveOpenForPlayers, type LiveState, type LiveTarget } from "@/lib/live";
import { formatOf, hasRounds, reachedLimit, roundGoalsOf, type Round } from "@/lib/rounds";
import { createAdminClient } from "@/lib/supabase/admin";
import { undoErrorMessage } from "@/lib/history";
import { sameNameTaken } from "@/lib/names";
import { parseBirthday } from "@/lib/birthday";
import type { Attendance, FixedTeam, Game, GameGoal, Match, Member, MemberKind, Position } from "@/lib/types";

// As permissões (só o organizador, grupo com assinatura em dia, o próprio jogador na presença)
// são garantidas pela RLS do banco; as ações só carregam o grupo inteiro quando precisam dos dados.

function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

const isMonth = (v: string) => /^\d{4}-\d{2}-01$/.test(v);

function clampInt(value: string, min: number, max: number, fallback: number) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

// ---------------------------------------------------------------------------
// Presença
// ---------------------------------------------------------------------------

export async function setAttendance(fd: FormData) {
  const groupId = str(fd, "group_id");
  const gameId = str(fd, "game_id");
  const memberId = str(fd, "member_id");
  const going = str(fd, "going") === "1";
  if (!groupId) return;
  // Sem carregar o grupo inteiro: a RLS garante que só o próprio jogador ou o organizador mudam.
  const supabase = await createClient();

  const before = await gameAttendances(supabase, gameId);
  const current = before.find((a) => a.member_id === memberId);

  if (!current) {
    await supabase.from("attendances").insert({ game_id: gameId, member_id: memberId, going });
  } else if (current.going !== going) {
    // Voltar a confirmar vai para o fim da fila.
    const { error } = await supabase
      .from("attendances")
      .update({ going, confirmed_at: new Date().toISOString() })
      .eq("game_id", gameId)
      .eq("member_id", memberId);
    // Desistiu: o primeiro da lista de espera sobe e recebe o aviso.
    if (!error && current.going) after(() => notifyPromotions(groupId, gameId, before));
  }
  refresh();
}

export async function clearAttendance(fd: FormData) {
  const groupId = str(fd, "group_id");
  const gameId = str(fd, "game_id");
  const memberId = str(fd, "member_id");
  const supabase = await createClient();
  const before = await gameAttendances(supabase, gameId);
  const { error } = await supabase.from("attendances").delete().eq("game_id", gameId).eq("member_id", memberId);
  if (!error && groupId && before.some((a) => a.member_id === memberId && a.going)) {
    after(() => notifyPromotions(groupId, gameId, before));
  }
  refresh();
}

export type GuestState = { error?: string; added?: string };

/**
 * Põe um convidado só neste jogo (quando faltar gente). Ele não entra em Jogadores e não paga
 * (fica isento). Entra no time escolhido: nos times do jogo, se já estão montados, ou nos times
 * fixos do mês, para já entrar no time certo quando o organizador usar os times fixos.
 * Se já veio como convidado antes com o mesmo nome, reaproveita (gols e notas ficam juntos).
 */
export async function addGuest(_prev: GuestState, fd: FormData): Promise<GuestState> {
  const groupId = str(fd, "group_id");
  const gameId = str(fd, "game_id");
  const name = str(fd, "name").slice(0, 60);
  if (!name) return { error: "Escreva o nome do convidado." };
  const ctx = await getGroupContext(groupId);
  if (!ctx.isOrganizer || ctx.readOnly) return { error: "Só o organizador pode pôr convidados." };
  const { supabase, members, group } = ctx;
  const value = str(fd, "position");
  const position: Position = ALL_POSITIONS.includes(value as Position) ? (value as Position) : "linha";
  const key = name.toLocaleLowerCase("pt-BR");
  if (members.some((m) => !m.guest && m.active && m.name.toLocaleLowerCase("pt-BR") === key)) {
    return { error: `${name} já é do grupo. Marque a presença em “Marcar presença de outros jogadores”.` };
  }

  let memberId = members.find((m) => m.guest && m.name.toLocaleLowerCase("pt-BR") === key)?.id;
  if (memberId) {
    await supabase.from("members").update({ position, active: true, exempt: true }).eq("id", memberId).eq("group_id", groupId);
  } else {
    const { data, error } = await supabase
      .from("members")
      .insert({ group_id: groupId, name, position, kind: "avulso", guest: true, exempt: true })
      .select("id")
      .single();
    if (error || !data) {
      return { error: error?.message.includes("guest") ? "Falta rodar a atualização do banco (convidados) no Supabase." : "Não deu para pôr o convidado. Tente de novo." };
    }
    memberId = data.id as string;
  }
  await saveSkill(supabase, groupId, memberId, clampInt(str(fd, "skill"), 1, 5, 3));

  const team = str(fd, "team");
  const { data: game } = await supabase.from("games").select("teams").eq("id", gameId).single<Pick<Game, "teams">>();
  const drawn = !!game?.teams?.length;
  // Ainda sem sorteio: o time escolhido fica guardado só na presença deste jogo
  // (não nos times fixos do mês), e vale quando o organizador usar os times fixos.
  const gameTeam = !drawn && team ? team.slice(0, 30) : null;

  const { data: current } = await supabase
    .from("attendances")
    .select("going")
    .eq("game_id", gameId)
    .eq("member_id", memberId)
    .maybeSingle<{ going: boolean }>();
  const { error: attendanceError } = !current
    ? await supabase.from("attendances").insert({ game_id: gameId, member_id: memberId, going: true, team: gameTeam })
    : await supabase
        .from("attendances")
        .update(current.going ? { team: gameTeam } : { going: true, team: gameTeam, confirmed_at: new Date().toISOString() })
        .eq("game_id", gameId)
        .eq("member_id", memberId);
  if (attendanceError) {
    return {
      error: attendanceError.message.includes("team")
        ? "Falta rodar a atualização do banco (time do convidado) no Supabase."
        : "Não deu para pôr o convidado. Tente de novo.",
    };
  }

  let joined = gameTeam ?? "";
  if (drawn && game?.teams) {
    // Times do jogo já montados: entra direto no time escolhido.
    const player = { member_id: memberId, name, position: positionOf(sportOf(group.sport), position) };
    await supabase.from("games").update({ teams: addToTeam(game.teams, player, team) }).eq("id", gameId);
    joined = team;
  }
  refresh();
  return { added: joined ? `${name} entrou no ${joined}` : `${name} entrou na lista` };
}

/** Tira o convidado da lista e do time deste jogo. */
export async function removeGuest(fd: FormData) {
  const gameId = str(fd, "game_id");
  const memberId = str(fd, "member_id");
  const supabase = await createClient();
  const { data: game } = await supabase.from("games").select("teams").eq("id", gameId).single<Pick<Game, "teams">>();
  if (game?.teams?.length) {
    await supabase.from("games").update({ teams: removeFromTeams(game.teams, memberId) }).eq("id", gameId);
  }
  await clearAttendance(fd);
}

async function gameAttendances(supabase: Client, gameId: string) {
  const { data } = await supabase.from("attendances").select("*").eq("game_id", gameId).returns<Attendance[]>();
  return data ?? [];
}

// ---------------------------------------------------------------------------
// Avisos no celular (organizador)
// ---------------------------------------------------------------------------

export type PushState = { message?: string; error?: string };

async function organizerOf(groupId: string) {
  const ctx = await getGroupContext(groupId);
  return ctx.isOrganizer && !ctx.readOnly ? ctx : null;
}

/** Lembra quem ainda não respondeu se vai ao jogo. */
export async function pushPending(_prev: PushState, fd: FormData): Promise<PushState> {
  const groupId = str(fd, "group_id");
  if (!(await organizerOf(groupId))) return { error: "Só o organizador pode mandar avisos." };
  const sent = await notifyPending(groupId, str(fd, "game_id"));
  return sent ? { message: `Aviso enviado para ${sent} celular${sent > 1 ? "es" : ""}.` } : { error: "Ninguém pendente está com os avisos ativados." };
}

/** Recado livre para todos os jogadores (ex.: "jogo cancelado por causa da chuva"). */
export async function pushMessage(_prev: PushState, fd: FormData): Promise<PushState> {
  const groupId = str(fd, "group_id");
  const text = str(fd, "text").slice(0, 200);
  if (!text) return { error: "Escreva o recado." };
  const ctx = await organizerOf(groupId);
  if (!ctx) return { error: "Só o organizador pode mandar avisos." };
  const sent = await notifyGroup(groupId, text, ctx.user.id);
  return sent ? { message: `Recado enviado para ${sent} celular${sent > 1 ? "es" : ""}.` } : { error: "Nenhum jogador está com os avisos ativados ainda." };
}

// ---------------------------------------------------------------------------
// Cancelar o jogo
// ---------------------------------------------------------------------------

export type CancelState = { error?: string };

/** Cancela o jogo (com motivo opcional) e avisa o grupo no celular. Dá para desfazer. */
export async function cancelGame(_prev: CancelState, fd: FormData): Promise<CancelState> {
  return setCanceled(fd, true);
}

/** Desfaz o cancelamento: a lista volta como estava. */
export async function restoreGame(_prev: CancelState, fd: FormData): Promise<CancelState> {
  return setCanceled(fd, false);
}

async function setCanceled(fd: FormData, canceled: boolean): Promise<CancelState> {
  const groupId = str(fd, "group_id");
  const gameId = str(fd, "game_id");
  const ctx = await organizerOf(groupId);
  if (!ctx) return { error: "Só o organizador pode cancelar o jogo." };
  const reason = str(fd, "reason").slice(0, 120);
  const { data, error } = await ctx.supabase
    .from("games")
    .update(canceled ? { canceled_at: new Date().toISOString(), cancel_reason: reason || null } : { canceled_at: null, cancel_reason: null })
    .eq("id", gameId)
    .eq("group_id", groupId)
    .select("id");
  if (error) {
    return {
      error: error.message.includes("canceled_at")
        ? "Falta rodar a atualização do banco (cancelar jogo) no Supabase."
        : "Não deu para salvar. Tente de novo.",
    };
  }
  if (!data?.length) return { error: "Jogo não encontrado." };
  if (fd.get("notify") === "1") after(() => notifyCancel(groupId, gameId, ctx.user.id, canceled));
  refresh();
  return {};
}

// ---------------------------------------------------------------------------
// Sorteio
// ---------------------------------------------------------------------------

export async function addApartRule(fd: FormData) {
  const groupId = str(fd, "group_id");
  const [a, b] = [str(fd, "member_a"), str(fd, "member_b")].sort();
  if (!a || !b || a === b) return;
  const supabase = await createClient();
  await supabase.from("member_apart").insert({ group_id: groupId, member_a: a, member_b: b });
  refresh();
}

export async function removeApartRule(fd: FormData) {
  const supabase = await createClient();
  await supabase.from("member_apart").delete().eq("id", str(fd, "rule_id")).eq("group_id", str(fd, "group_id"));
  refresh();
}

async function confirmedForGame(groupId: string, gameId: string) {
  const ctx = await getGroupContext(groupId);
  if (!ctx.isOrganizer) return null;
  return gameData(ctx, gameId);
}

/** O jogo, os confirmados e o resto que o sorteio e o placar precisam (lido como o usuário, pela RLS). */
async function gameData(ctx: Awaited<ReturnType<typeof getGroupContext>>, gameId: string) {
  const { supabase, group, members } = ctx;
  const [{ data: game }, { data: attendances }] = await Promise.all([
    supabase.from("games").select("*").eq("id", gameId).eq("group_id", group.id).single<Game>(),
    supabase.from("attendances").select("*").eq("game_id", gameId).returns<Attendance[]>(),
  ]);
  if (!game) return null;
  const { confirmed } = splitList(attendances ?? [], members, group.max_players, game.starts_at, group.priority_hours);
  const sport = sportOf(group.sport);
  return {
    supabase,
    game,
    userId: ctx.user.id,
    apart: await apartPairs(supabase, group.id),
    players: confirmed.map(({ member }) => toDrawPlayer(sport, member)),
    guestIds: new Set(confirmed.filter((e) => e.member.guest).map((e) => e.member.id)),
    guestTeams: guestTeams(attendances ?? [], members),
  };
}

export async function drawTeamsAction(fd: FormData) {
  const gameId = str(fd, "game_id");
  const data = await confirmedForGame(str(fd, "group_id"), gameId);
  if (!data) return;
  const teams = drawTeams(data.players, clampInt(str(fd, "teams"), 2, 8, 2), Math.random, data.apart);
  const { error } = await data.supabase.from("games").update({ teams }).eq("id", gameId);
  if (!error) after(() => notifyTeamsDrawn(data.game.group_id, gameId, data.userId));
  refresh();
}

/** Times do jogo montados com os times fixos do mês (null se o mês não tem times fixos). */
async function fixedTeamsForGame(groupId: string, data: NonNullable<Awaited<ReturnType<typeof gameData>>>) {
  const { data: fixed } = await data.supabase
    .from("fixed_teams")
    .select("*")
    .eq("group_id", groupId)
    .eq("month", monthOf(data.game.starts_at))
    .order("sort")
    .returns<FixedTeam[]>();
  if (!fixed?.length) return null;
  // Convidado vai no time escolhido para ele neste jogo; se já estava num time do jogo, continua nele.
  const guestTeam = new Map(data.guestTeams);
  for (const t of data.game.teams ?? []) for (const p of t.players) if (data.guestIds.has(p.member_id)) guestTeam.set(p.member_id, t.name);
  return teamsFromFixed(withGuestTeams(fixed, guestTeam), data.players, data.apart);
}

/**
 * Jogo contra time de fora (formato "fora"): a turma confirmada contra o adversário do dia
 * (o salvo no jogo ou o do amistoso marcado no mesmo dia). null se não for esse formato ou faltar o adversário.
 */
async function opponentTeamsForGame(
  ctx: Awaited<ReturnType<typeof getGroupContext>>,
  data: NonNullable<Awaited<ReturnType<typeof gameData>>>,
) {
  if (formatOf(ctx.group.game_format) !== "fora") return null;
  const { data: matches } = await data.supabase
    .from("matches")
    .select("starts_at, opponent")
    .eq("group_id", ctx.group.id)
    .returns<Pick<Match, "starts_at" | "opponent">[]>();
  const opponent = opponentOf(data.game, matches ?? []);
  // Salva o adversário junto com os times: assim o jogo entra no histórico dos amistosos.
  return opponent ? { teams: opponentTeams(ctx.group.name, opponent, data.players), opponent } : null;
}

/** Adversário do jogo (formato contra time de fora). Muda o nome do time de lá se o placar já tem times. */
export async function setOpponent(fd: FormData) {
  const groupId = str(fd, "group_id");
  const gameId = str(fd, "game_id");
  const ctx = await getGroupContext(groupId);
  if (!ctx.isOrganizer || ctx.readOnly) return;
  const opponent = cleanOpponent(str(fd, "opponent"));
  const { data: game } = await ctx.supabase.from("games").select("*").eq("id", gameId).eq("group_id", groupId).single<Game>();
  if (!game) return;
  // Já tem placar com os dois times (nós x eles): só troca o nome do adversário.
  const teams =
    opponent && game.teams?.length === 2 && game.teams[1].players.length === 0
      ? [game.teams[0], opponentTeams(ctx.group.name, opponent, [])[1]]
      : undefined;
  await ctx.supabase
    .from("games")
    .update({ opponent: opponent || null, ...(teams ? { teams } : {}) })
    .eq("id", gameId)
    .eq("group_id", groupId);
  refresh();
}

/** Monta os times do jogo com os times fixos do mês. */
export async function applyFixedTeams(fd: FormData) {
  const groupId = str(fd, "group_id");
  const gameId = str(fd, "game_id");
  const data = await confirmedForGame(groupId, gameId);
  if (!data) return;
  const teams = await fixedTeamsForGame(groupId, data);
  if (!teams) return;
  const { error } = await data.supabase.from("games").update({ teams }).eq("id", gameId);
  if (!error) after(() => notifyTeamsDrawn(groupId, gameId, data.userId));
  refresh();
}

/** Troca um jogador de time depois do sorteio (só o organizador; a RLS garante). */
export async function movePlayerTeam(fd: FormData) {
  const groupId = str(fd, "group_id");
  const gameId = str(fd, "game_id");
  const ctx = await getGroupContext(groupId);
  if (!ctx.isOrganizer || ctx.readOnly) return;
  const { data: game } = await ctx.supabase
    .from("games")
    .select("teams")
    .eq("id", gameId)
    .eq("group_id", groupId)
    .single<Pick<Game, "teams">>();
  if (!game?.teams?.length) return;
  const teams = moveToTeam(game.teams, str(fd, "member_id"), Number.parseInt(str(fd, "team"), 10));
  if (teams !== game.teams) await ctx.supabase.from("games").update({ teams }).eq("id", gameId);
  refresh();
}

export async function clearTeams(fd: FormData) {
  const supabase = await createClient();
  await supabase.from("games").update({ teams: null }).eq("id", str(fd, "game_id"));
  refresh();
}

// ---------------------------------------------------------------------------
// Depois do jogo: placar, gols e notas
// ---------------------------------------------------------------------------

/** Placar por time e gols por jogador; campos "score_<i>" e "goals_<member_id>". */
export async function saveResult(fd: FormData) {
  const gameId = str(fd, "game_id");
  const supabase = await createClient();
  const scores: number[] = [];
  for (let i = 0; fd.has(`score_${i}`); i++) scores.push(clampInt(str(fd, `score_${i}`), 0, 99, 0));
  const goals = [...fd.keys()]
    .filter((k) => k.startsWith("goals_"))
    .map((k) => ({ game_id: gameId, member_id: k.slice(6), goals: clampInt(str(fd, k), 0, 50, 0) }));

  // Jogo sem times salvos, mas com times fixos no mês: o placar é dos times fixos,
  // então eles passam a ser os times do jogo (sem avisar ninguém, o jogo já foi).
  let teamsUpdate = {};
  if (scores.length === 2 && fd.get("use_opponent") === "1") {
    const groupId = str(fd, "group_id");
    const ctx = await getGroupContext(groupId);
    if (!ctx.isOrganizer) return;
    const data = await gameData(ctx, gameId);
    if (!data) return;
    if (!data.game.teams) {
      const vs = await opponentTeamsForGame(ctx, data);
      if (!vs) return;
      teamsUpdate = vs;
    }
  } else if (scores.length && fd.get("use_fixed") === "1") {
    const groupId = str(fd, "group_id");
    const data = await confirmedForGame(groupId, gameId);
    if (!data) return;
    if (!data.game.teams) {
      const teams = await fixedTeamsForGame(groupId, data);
      if (!teams || teams.length !== scores.length) return;
      teamsUpdate = { teams };
    }
  }

  // Várias partidas no dia: o placar geral vem das partidas, aqui só os gols de cada um.
  if (fd.get("keep_scores") !== "1") {
    const { error } = await supabase
      .from("games")
      .update({ scores: scores.length ? scores : null, ...teamsUpdate })
      .eq("id", gameId);
    if (error) return;
  }
  // Gols contra (marcados ao vivo) continuam como estavam.
  const { data: oldRows } = await supabase.from("game_goals").select("*").eq("game_id", gameId).returns<GameGoal[]>();
  const ownOf = new Map((oldRows ?? []).filter((g) => (g.own_goals ?? 0) > 0).map((g) => [g.member_id, g.own_goals ?? 0]));
  await supabase.from("game_goals").delete().eq("game_id", gameId);
  const rows = [
    // Todas as linhas com own_goals ou nenhuma (sem gol contra, funciona antes da migração).
    ...goals.filter((g) => g.goals > 0).map((g) => (ownOf.size ? { ...g, own_goals: ownOf.get(g.member_id) ?? 0 } : g)),
    ...[...ownOf]
      .filter(([id]) => !goals.some((g) => g.member_id === id && g.goals > 0))
      .map(([member_id, own_goals]) => ({ game_id: gameId, member_id, goals: 0, own_goals })),
  ];
  if (rows.length) await supabase.from("game_goals").insert(rows);
  refresh();
}

/**
 * Placar ao vivo: um gol a mais ou a menos, salvo na hora. O organizador marca e corrige
 * quando quiser; qualquer jogador do grupo marca só durante o jogo (liveOpenForPlayers).
 * Com memberId mexe nos gols
 * do jogador e no placar do time dele; com ownGoal + team é gol contra do jogador, que
 * vai para o time `team`; só com team é gol sem autor, só no placar.
 * Jogo sem times salvos mas com times fixos no mês: os times fixos viram os times do jogo.
 * Devolve o placar e os gols como ficaram no banco (ou null se não deu).
 */
export async function liveGoal(input: {
  groupId: string;
  gameId: string;
  delta: 1 | -1;
  memberId?: string;
  ownGoal?: string;
  team?: number;
}): Promise<LiveState | null> {
  const { groupId, gameId } = input;
  const delta = input.delta === -1 ? -1 : 1;
  const live = await liveAccess(groupId, gameId);
  if (!live) return null;
  const { supabase, data, teams, teamsUpdate, rounds, roundGoals } = live;
  const { game } = data;

  const { data: goalRows } = await supabase.from("game_goals").select("*").eq("game_id", gameId).returns<GameGoal[]>();
  const rows = goalRows ?? [];
  const before: LiveState = {
    scores: game.scores,
    goals: Object.fromEntries(rows.filter((g) => g.goals > 0).map((g) => [g.member_id, g.goals])),
    ownGoals: Object.fromEntries(rows.filter((g) => (g.own_goals ?? 0) > 0).map((g) => [g.member_id, g.own_goals ?? 0])),
    ...(rounds ? { round: rounds.at(-1) ?? null } : {}),
  };
  // Só quem está nos times (ou, sem times, na lista de confirmados) ou já tem gol na linha.
  const known = (id: string) =>
    rows.some((g) => g.member_id === id) ||
    (teams
      ? teams.some((t) => t.players.some((p) => p.member_id === id))
      : data.players.some((p) => p.member_id === id));
  const team = Number.isInteger(input.team) ? (input.team as number) : -1;
  let target: LiveTarget;
  let memberId: string | null = null;
  if (input.memberId) {
    memberId = input.memberId;
    target = { memberId };
  } else if (input.ownGoal) {
    memberId = input.ownGoal;
    if (teams && team < 0) return null;
    target = { ownGoal: memberId, team };
  } else {
    if (!teams || team < 0) return null;
    target = { team };
  }
  if (memberId && !known(memberId)) return null;
  const next = applyLiveGoal(before, teams, delta, target, roundGoals);
  if (next === before) return before;

  if (memberId) {
    const id = memberId;
    const row = rows.find((g) => g.member_id === id);
    const goals = next.goals[id] ?? 0;
    const ownGoals = next.ownGoals[id] ?? 0;
    // Só manda own_goals quando tem gol contra, para funcionar antes da migração.
    const values = { goals, ...(ownGoals || (row?.own_goals ?? 0) ? { own_goals: ownGoals } : {}) };
    const res =
      !goals && !ownGoals
        ? await supabase.from("game_goals").delete().eq("game_id", gameId).eq("member_id", id)
        : row
          ? await supabase.from("game_goals").update(values).eq("game_id", gameId).eq("member_id", id)
          : await supabase.from("game_goals").insert({ game_id: gameId, member_id: id, ...values });
    if (res.error) return null;
  }
  if (teams && (JSON.stringify(next.scores) !== JSON.stringify(before.scores) || "teams" in teamsUpdate)) {
    const { error } = await supabase
      .from("games")
      .update({ scores: next.scores, ...teamsUpdate })
      .eq("id", gameId)
      .eq("group_id", groupId);
    if (error) return null;
  }
  if (next.round && next.round !== before.round) {
    const r = next.round;
    const { error } = await supabase
      .from("game_rounds")
      .update({ home_score: r.home_score, away_score: r.away_score, goals: r.goals, own_goals: r.own_goals, finished: r.finished })
      .eq("id", r.id)
      .eq("game_id", gameId);
    if (error) return null;
  }
  return next;
}

/**
 * Quem pode mexer no placar ao vivo deste jogo e com qual chave: o organizador sempre
 * (pela RLS); qualquer jogador do grupo só durante o jogo. A RLS só deixa o organizador
 * gravar gols, placar e partidas: para o jogador, o servidor confere tudo aqui (é do grupo,
 * grupo em dia, jogo do grupo rolando) e grava com a chave secreta, só neste jogo.
 * Também traz os times do placar (os do jogo ou os fixos do mês) e as partidas do dia.
 */
async function liveAccess(groupId: string, gameId: string) {
  const ctx = await getGroupContext(groupId);
  if (!ctx.me || ctx.readOnly) return null;
  const data = await gameData(ctx, gameId);
  if (!data || data.game.group_id !== groupId) return null;
  const { game } = data;
  if (new Date(game.starts_at).getTime() > Date.now()) return null;
  let supabase: Pick<typeof ctx.supabase, "from"> = ctx.supabase;
  if (!ctx.isOrganizer) {
    if (!liveOpenForPlayers(game.starts_at)) return null;
    const admin = createAdminClient();
    if (!admin) return null;
    supabase = admin;
  }

  let teams = game.teams;
  let teamsUpdate: { teams?: NonNullable<Game["teams"]>; opponent?: string } = {};
  if (!teams) {
    const vs = await opponentTeamsForGame(ctx, data);
    const fixed = vs?.teams ?? (await fixedTeamsForGame(groupId, data));
    if (fixed && fixed.length >= 2) {
      teams = fixed;
      teamsUpdate = vs ?? { teams };
    }
  }

  // Formato com várias partidas: sem a migração 20261126000000 a tabela não existe e vale o jogo único.
  let rounds: Round[] | null = null;
  if (hasRounds(formatOf(ctx.group.game_format)) && teams) {
    const { data: list, error } = await supabase
      .from("game_rounds")
      .select("*")
      .eq("game_id", gameId)
      .order("seq")
      .returns<Round[]>();
    if (!error) rounds = list ?? [];
  }
  return { ctx, supabase, data, teams, teamsUpdate, rounds, roundGoals: roundGoalsOf(ctx.group.round_goals) };
}

/**
 * Começa a próxima partida do dia entre os times `home` e `away` (posições nos times do jogo).
 * A que estava rolando acaba. Organizador sempre; jogadores durante o jogo, como nos gols.
 */
export async function startRound(input: { groupId: string; gameId: string; home: number; away: number }): Promise<boolean> {
  const live = await liveAccess(input.groupId, input.gameId);
  if (!live?.rounds || !live.teams) return false;
  const { supabase, teams, teamsUpdate, rounds } = live;
  const home = Number(input.home);
  const away = Number(input.away);
  const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < teams.length;
  if (!valid(home) || !valid(away) || home === away) return false;
  // Placar geral zerado já na primeira partida, para o jogo entrar na classificação mesmo com 0 x 0.
  const scoresUpdate = live.data.game.scores?.length === teams.length ? {} : { scores: teams.map(() => 0) };
  if ("teams" in teamsUpdate || "scores" in scoresUpdate) {
    const { error } = await supabase
      .from("games")
      .update({ ...teamsUpdate, ...scoresUpdate })
      .eq("id", input.gameId)
      .eq("group_id", input.groupId);
    if (error) return false;
  }
  const open = rounds.filter((r) => !r.finished);
  if (open.length) {
    const { error } = await supabase
      .from("game_rounds")
      .update({ finished: true })
      .in("id", open.map((r) => r.id));
    if (error) return false;
  }
  const seq = (rounds.at(-1)?.seq ?? 0) + 1;
  const { error } = await supabase
    .from("game_rounds")
    .insert({ game_id: input.gameId, group_id: input.groupId, seq, home, away });
  refresh();
  return !error;
}

/** Encerra a partida (acabou o tempo) ou reabre a última (encerrou sem querer). */
export async function setRoundFinished(input: { groupId: string; gameId: string; roundId: string; finished: boolean }): Promise<boolean> {
  const live = await liveAccess(input.groupId, input.gameId);
  if (!live?.rounds) return false;
  const last = live.rounds.at(-1);
  const round = live.rounds.find((r) => r.id === input.roundId);
  if (!round) return false;
  // Reabrir só a última, e não se já chegou ao limite de gols (ela fecharia de novo).
  if (!input.finished && (round !== last || reachedLimit(round, live.roundGoals))) return false;
  const { error } = await live.supabase
    .from("game_rounds")
    .update({ finished: !!input.finished })
    .eq("id", round.id)
    .eq("game_id", input.gameId);
  refresh();
  return !error;
}

/**
 * Só o organizador: apaga uma partida do dia. Os gols dela saem do placar geral e da artilharia.
 */
export async function deleteRound(fd: FormData) {
  const groupId = str(fd, "group_id");
  const gameId = str(fd, "game_id");
  const live = await liveAccess(groupId, gameId);
  if (!live?.rounds || !live.ctx.isOrganizer) return;
  const { supabase, data, rounds } = live;
  const round = rounds.find((r) => r.id === str(fd, "round_id"));
  if (!round) return;
  const { error } = await supabase.from("game_rounds").delete().eq("id", round.id).eq("game_id", gameId);
  if (error) return;
  const game = data.game;
  if (game.teams && game.scores) {
    const scores = game.teams.map((_, i) => game.scores?.[i] ?? 0);
    scores[round.home] = Math.max(0, (scores[round.home] ?? 0) - round.home_score);
    scores[round.away] = Math.max(0, (scores[round.away] ?? 0) - round.away_score);
    await supabase.from("games").update({ scores }).eq("id", gameId).eq("group_id", groupId);
  }
  const { data: goalRows } = await supabase.from("game_goals").select("*").eq("game_id", gameId).returns<GameGoal[]>();
  for (const g of goalRows ?? []) {
    const goals = Math.max(0, g.goals - (round.goals?.[g.member_id] ?? 0));
    const own = Math.max(0, (g.own_goals ?? 0) - (round.own_goals?.[g.member_id] ?? 0));
    if (goals === g.goals && own === (g.own_goals ?? 0)) continue;
    if (!goals && !own) await supabase.from("game_goals").delete().eq("game_id", gameId).eq("member_id", g.member_id);
    else await supabase.from("game_goals").update({ goals, ...(g.own_goals != null ? { own_goals: own } : {}) }).eq("game_id", gameId).eq("member_id", g.member_id);
  }
  refresh();
}


/**
 * Depois do jogo o organizador corrige quem jogou: campos "who_<member_id>" com
 * "" (não jogou), "1" (jogou, jogo sem times) ou o índice do time do jogo.
 * Ajusta a presença, os times salvos e apaga gols de quem não jogou. Ninguém é avisado.
 */
export async function saveLineup(fd: FormData) {
  const groupId = str(fd, "group_id");
  const gameId = str(fd, "game_id");
  const ctx = await getGroupContext(groupId);
  if (!ctx.isOrganizer || ctx.readOnly) return;
  const { supabase, members, group } = ctx;
  const [{ data: game }, { data: attendances }] = await Promise.all([
    supabase.from("games").select("*").eq("id", gameId).eq("group_id", group.id).single<Game>(),
    supabase.from("attendances").select("*").eq("game_id", gameId).returns<Attendance[]>(),
  ]);
  if (!game || new Date(game.starts_at).getTime() > Date.now()) return;

  const byId = new Map(members.map((m) => [m.id, m]));
  const choice = new Map<string, string>();
  for (const k of fd.keys()) {
    if (k.startsWith("who_") && byId.has(k.slice(4))) choice.set(k.slice(4), str(fd, k));
  }
  const current = new Map((attendances ?? []).map((a) => [a.member_id, a]));
  const now = new Date().toISOString();

  for (const [memberId, value] of choice) {
    const playing = value !== "";
    const a = current.get(memberId);
    if (playing && !a) {
      await supabase.from("attendances").insert({ game_id: gameId, member_id: memberId, going: true });
    } else if (a && a.going !== playing) {
      await supabase
        .from("attendances")
        .update(playing ? { going: true, confirmed_at: now } : { going: false })
        .eq("game_id", gameId)
        .eq("member_id", memberId);
    }
  }

  // Times salvos: cada um fica no time escolhido e quem não jogou sai. Os times
  // continuam na mesma ordem (o placar é guardado pela posição de cada time).
  if (game.teams) {
    const sport = sportOf(group.sport);
    const teams = game.teams.map((t, i) => {
      const kept = t.players.filter((p) => !choice.has(p.member_id) || choice.get(p.member_id) === String(i));
      const keptIds = new Set(kept.map((p) => p.member_id));
      const added = [...choice]
        .filter(([mid, v]) => v === String(i) && !keptIds.has(mid))
        .map(([mid]) => {
          const { member_id, name, position } = toDrawPlayer(sport, byId.get(mid)!);
          return { member_id, name, position };
        });
      return { name: t.name, players: [...kept, ...added] };
    });
    await supabase.from("games").update({ teams }).eq("id", gameId);
  }

  const removed = [...choice].filter(([, v]) => v === "").map(([mid]) => mid);
  if (removed.length) await supabase.from("game_goals").delete().eq("game_id", gameId).in("member_id", removed);
  refresh();
}

/** Notas que o jogador logado deu; campos "rating_<member_id>" (vazio = sem nota). */
export async function saveRatings(fd: FormData) {
  const gameId = str(fd, "game_id");
  const raterId = str(fd, "rater_id");
  const supabase = await createClient();
  const ratings = [...fd.keys()]
    .filter((k) => k.startsWith("rating_") && str(fd, k))
    .map((k) => ({ game_id: gameId, rater_id: raterId, rated_id: k.slice(7), rating: clampInt(str(fd, k), 1, 10, 5) }));
  await supabase.from("game_ratings").delete().eq("game_id", gameId).eq("rater_id", raterId);
  if (ratings.length) await supabase.from("game_ratings").insert(ratings);
  refresh();
}

/** Voto do jogador logado no craque do jogo; campo "voted_id" (vazio = tira o voto). */
export async function saveMvpVote(fd: FormData) {
  const gameId = str(fd, "game_id");
  const voterId = str(fd, "voter_id");
  const votedId = str(fd, "voted_id");
  const supabase = await createClient();
  await supabase.from("game_mvp_votes").delete().eq("game_id", gameId).eq("voter_id", voterId);
  if (votedId && votedId !== voterId) {
    await supabase.from("game_mvp_votes").insert({ game_id: gameId, voter_id: voterId, voted_id: votedId });
  }
  refresh();
}

// ---------------------------------------------------------------------------
// Jogadores
// ---------------------------------------------------------------------------

/** À parte: sem a migração 20261031000000 a coluna não existe e o resto já foi salvo. */
async function saveExempt(supabase: Client, groupId: string, memberId: string, fd: FormData) {
  if (!fd.has("exempt")) return;
  await supabase.from("members").update({ exempt: str(fd, "exempt") === "1" }).eq("id", memberId).eq("group_id", groupId);
}

/** Aniversário (dia e mês). Sem a migração 20261130000000 não faz nada. */
async function saveBirthday(supabase: Client, groupId: string, memberId: string, fd: FormData) {
  if (!fd.has("birth_day")) return;
  const b = parseBirthday(fd.get("birth_day"), fd.get("birth_month"));
  await supabase
    .from("members")
    .update({ birth_day: b?.day ?? null, birth_month: b?.month ?? null })
    .eq("id", memberId)
    .eq("group_id", groupId);
}

function memberFields(fd: FormData) {
  const value = str(fd, "position");
  const position: Position = ALL_POSITIONS.includes(value as Position) ? (value as Position) : "linha";
  const kindValue = str(fd, "kind");
  const kind: MemberKind = kindValue === "mensalista" || kindValue === "socio" ? kindValue : "avulso";
  return { name: str(fd, "name").slice(0, 60), position, kind };
}

type Client = Awaited<ReturnType<typeof createClient>>;

async function saveSkill(supabase: Client, groupId: string, memberId: string, skill: number) {
  const { data } = await supabase.from("member_skills").select("member_id").eq("member_id", memberId).maybeSingle();
  if (data) await supabase.from("member_skills").update({ skill }).eq("member_id", memberId);
  else await supabase.from("member_skills").insert({ member_id: memberId, group_id: groupId, skill });
}

/** Telefone do jogador (só o organizador vê). Sem a migração 20261020000000 não faz nada. */
async function savePhone(supabase: Client, groupId: string, memberId: string, phone: string) {
  const { data, error } = await supabase.from("member_contacts").select("member_id").eq("member_id", memberId).maybeSingle();
  if (error) return;
  if (data) await supabase.from("member_contacts").update({ phone }).eq("member_id", memberId);
  else if (phone) await supabase.from("member_contacts").insert({ member_id: memberId, group_id: groupId, phone });
}

/** Outro jogador do grupo já tem esse nome (sem diferença de maiúsculas e acentos)? */
async function nameTaken(supabase: Awaited<ReturnType<typeof createClient>>, groupId: string, name: string, exceptId?: string) {
  const { data } = await supabase.from("members").select("id, name, active, guest").eq("group_id", groupId);
  return sameNameTaken(name, data ?? [], exceptId);
}

export async function addMember(fd: FormData) {
  const groupId = str(fd, "group_id");
  const supabase = await createClient();
  // "Convidado" escolhido em Jogadores: vai como convidado do próximo jogo, não como jogador do grupo.
  if (str(fd, "kind") === "convidado") {
    const { data: gameId } = await supabase.rpc("ensure_next_game", { p_group_id: groupId });
    if (typeof gameId !== "string") return;
    fd.set("game_id", gameId);
    const result = await addGuest({}, fd);
    if (result.error) return;
    redirect(`/g/${groupId}?convidado=${encodeURIComponent(str(fd, "name").slice(0, 60))}`);
  }
  const fields = memberFields(fd);
  if (!fields.name) return;
  if (await nameTaken(supabase, groupId, fields.name)) redirect(`/g/${groupId}/jogadores?nome=${encodeURIComponent(fields.name)}`);
  const { data } = await supabase.from("members").insert({ group_id: groupId, ...fields }).select("id").single();
  if (data) {
    await saveExempt(supabase, groupId, data.id, fd);
    await saveBirthday(supabase, groupId, data.id, fd);
    await saveSkill(supabase, groupId, data.id, clampInt(str(fd, "skill"), 1, 5, 3));
    await savePhone(supabase, groupId, data.id, str(fd, "phone").slice(0, 30));
  }
  refresh();
}

export async function updateMember(fd: FormData) {
  const groupId = str(fd, "group_id");
  const memberId = str(fd, "member_id");
  const supabase = await createClient();
  const fields = memberFields(fd);
  if (!fields.name) return;
  if (await nameTaken(supabase, groupId, fields.name, memberId)) {
    redirect(`/g/${groupId}/jogadores?nome=${encodeURIComponent(fields.name)}`);
  }
  await supabase.from("members").update(fields).eq("id", memberId).eq("group_id", groupId);
  await saveExempt(supabase, groupId, memberId, fd);
  await saveBirthday(supabase, groupId, memberId, fd);
  await saveSkill(supabase, groupId, memberId, clampInt(str(fd, "skill"), 1, 5, 3));
  await savePhone(supabase, groupId, memberId, str(fd, "phone").slice(0, 30));
  refresh();
}

export async function setMemberActive(fd: FormData) {
  const groupId = str(fd, "group_id");
  const supabase = await createClient();
  await supabase
    .from("members")
    .update({ active: str(fd, "active") === "1" })
    .eq("id", str(fd, "member_id"))
    .eq("group_id", groupId)
    .eq("is_organizer", false);
  refresh();
}

export type OrganizerState = { error?: string };

export async function setOrganizer(_prev: OrganizerState, fd: FormData): Promise<OrganizerState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_organizer", {
    p_member_id: str(fd, "member_id"),
    p_value: str(fd, "value") === "1",
  });
  if (error) {
    if (error.message.includes("pelo menos um")) return { error: "O grupo precisa de pelo menos um organizador. Promova outra pessoa antes." };
    if (error.message.includes("convite")) return { error: "A pessoa precisa entrar pelo link de convite antes de virar organizador." };
    return { error: "Não deu para mudar. Se a assinatura venceu, o grupo está só leitura." };
  }
  refresh();
  return {};
}

export type AccessLinkState = { url?: string; error?: string };

/** Gera o link pessoal de acesso do jogador (o anterior deixa de valer). */
export async function createAccessLink(_prev: AccessLinkState, fd: FormData): Promise<AccessLinkState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_member_link", { p_member_id: str(fd, "member_id") });
  if (error || typeof data !== "string") {
    if (error?.message.includes("e-mail")) return { error: "Essa pessoa já entra com e-mail. Ela continua entrando do mesmo jeito." };
    return { error: "Não deu para gerar o link. Se a assinatura venceu, o grupo está só leitura." };
  }
  return { url: `${await siteUrl()}/entrar/${data}` };
}

// ---------------------------------------------------------------------------
// Times fixos do mês
// ---------------------------------------------------------------------------

export async function createFixedTeams(fd: FormData) {
  const groupId = str(fd, "group_id");
  const month = str(fd, "month");
  if (!isMonth(month)) return;
  const { supabase, group, members, isOrganizer } = await getGroupContext(groupId);
  if (!isOrganizer) return;
  const count = clampInt(str(fd, "teams"), 2, 8, 2);
  const sport = sportOf(group.sport);
  const mensalistas = members
    .filter((m) => m.active && m.kind === "mensalista")
    .map((m) => toDrawPlayer(sport, m));
  const drawn =
    str(fd, "fill") === "1" && mensalistas.length >= 2
      ? drawTeams(mensalistas, count, Math.random, await apartPairs(supabase, groupId))
      : [];
  await supabase.from("fixed_teams").insert(
    Array.from({ length: count }, (_, i) => ({
      group_id: groupId,
      month,
      name: `Time ${i + 1}`,
      sort: i,
      member_ids: drawn[i]?.players.map((p) => p.member_id) ?? [],
    })),
  );
  refresh();
}

export async function copyFixedTeams(fd: FormData) {
  const groupId = str(fd, "group_id");
  const month = str(fd, "month");
  if (!isMonth(month)) return;
  const supabase = await createClient();
  const { data: previous } = await supabase
    .from("fixed_teams")
    .select("*")
    .eq("group_id", groupId)
    .eq("month", addMonths(month, -1))
    .order("sort")
    .returns<FixedTeam[]>();
  if (!previous?.length) return;
  // Convidados não passam para o mês seguinte: eles só estavam no time pelo jogo em que vieram.
  const { data: guests } = await supabase.from("members").select("id").eq("group_id", groupId).eq("guest", true);
  const guestIds = new Set((guests ?? []).map((g) => g.id as string));
  await supabase.from("fixed_teams").insert(
    previous.map(({ name, sort, member_ids }) => ({
      group_id: groupId,
      month,
      name,
      sort,
      member_ids: member_ids.filter((id) => !guestIds.has(id)),
    })),
  );
  refresh();
}

export async function addFixedTeam(fd: FormData) {
  const groupId = str(fd, "group_id");
  const month = str(fd, "month");
  if (!isMonth(month)) return;
  const supabase = await createClient();
  const { data: teams } = await supabase.from("fixed_teams").select("sort").eq("group_id", groupId).eq("month", month);
  const count = teams?.length ?? 0;
  if (count >= 8) return;
  const sort = Math.max(-1, ...(teams ?? []).map((t) => t.sort)) + 1;
  await supabase.from("fixed_teams").insert({ group_id: groupId, month, name: `Time ${count + 1}`, sort });
  refresh();
}

export async function renameFixedTeam(fd: FormData) {
  const name = str(fd, "name").slice(0, 30);
  if (!name) return;
  const supabase = await createClient();
  await supabase.from("fixed_teams").update({ name }).eq("id", str(fd, "team_id")).eq("group_id", str(fd, "group_id"));
  refresh();
}

export async function deleteFixedTeam(fd: FormData) {
  const supabase = await createClient();
  await supabase.from("fixed_teams").delete().eq("id", str(fd, "team_id")).eq("group_id", str(fd, "group_id"));
  refresh();
}

/** Põe o jogador num time do mês (ou em nenhum, com team_id vazio), tirando dos outros. */
export async function setPlayerTeam(fd: FormData) {
  const groupId = str(fd, "group_id");
  const month = str(fd, "month");
  const memberId = str(fd, "member_id");
  const teamId = str(fd, "team_id");
  if (!isMonth(month) || !memberId) return;
  const supabase = await createClient();
  const { data: teams } = await supabase
    .from("fixed_teams")
    .select("*")
    .eq("group_id", groupId)
    .eq("month", month)
    .returns<FixedTeam[]>();
  for (const t of teams ?? []) {
    const has = t.member_ids.includes(memberId);
    const want = t.id === teamId;
    if (has === want) continue;
    const member_ids = want ? [...t.member_ids, memberId] : t.member_ids.filter((id) => id !== memberId);
    await supabase.from("fixed_teams").update({ member_ids }).eq("id", t.id);
  }
  refresh();
}

// ---------------------------------------------------------------------------
// Classificação: campeonatos com datas
// ---------------------------------------------------------------------------

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export type ChampionshipState = { ok?: boolean; error?: string };

/** Cria um campeonato (ou muda, com championship_id): nome, início e fim. */
export async function saveChampionship(_prev: ChampionshipState, fd: FormData): Promise<ChampionshipState> {
  const groupId = str(fd, "group_id");
  const id = str(fd, "championship_id");
  const name = str(fd, "name").slice(0, 60);
  const starts_on = str(fd, "starts_on");
  const ends_on = str(fd, "ends_on");
  if (!name) return { error: "Dê um nome, como “1º turno 2026”." };
  if (!isDay(starts_on) || !isDay(ends_on)) return { error: "Escolha as datas de início e fim." };
  if (ends_on < starts_on) return { error: "O fim precisa ser depois do início." };
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("championships").update({ name, starts_on, ends_on }).eq("id", id).eq("group_id", groupId)
    : await supabase.from("championships").insert({ group_id: groupId, name, starts_on, ends_on });
  if (error) return { error: "Não deu para salvar. Se a assinatura venceu, o grupo está só leitura." };
  const billingStart = str(fd, "billing_start");
  if (fd.has("billing_start") && (!billingStart || isMonth(billingStart))) {
    // À parte: sem a migração 20261031000000 a coluna não existe e o resto já foi salvo.
    const { error: billingError } = await supabase.from("groups").update({ billing_start: billingStart || null }).eq("id", groupId);
    if (billingError) return { error: "Salvo, menos o início da cobrança: falta rodar a atualização do banco." };
  }
  if (fd.has("game_format")) {
    // À parte: sem a migração 20261126000000 as colunas não existem e o resto já foi salvo.
    const { error: formatError } = await supabase
      .from("groups")
      .update({ game_format: formatOf(str(fd, "game_format")), round_goals: roundGoalsOf(str(fd, "round_goals")) })
      .eq("id", groupId);
    if (formatError) return { error: "Salvo, menos o formato do jogo: falta rodar a atualização do banco." };
  }
  refresh();
  return { ok: true };
}

/** Cria 1º turno, 2º turno e anual do ano escolhido. */
export async function createSeason(fd: FormData) {
  const year = clampInt(str(fd, "year"), 2000, 2100, new Date().getFullYear());
  const list = seasonChampionships(year, str(fd, "first_ends"));
  if (!list) return;
  const groupId = str(fd, "group_id");
  const supabase = await createClient();
  await supabase.from("championships").insert(list.map((c) => ({ group_id: groupId, ...c })));
  refresh();
}

/** Como sai o campeão: decided_by, final_game_id e champion_ids (caixas marcadas). */
export async function saveChampionshipFinal(_prev: ChampionshipState, fd: FormData): Promise<ChampionshipState> {
  const decided_by = decidedByOf(str(fd, "decided_by"));
  const finalGame = str(fd, "final_game_id");
  const champion_ids = fd.getAll("champion_ids").map(String).filter(Boolean);
  if (decided_by === "final" && !finalGame) return { error: "Escolha qual jogo vai ser a final." };
  if (decided_by === "manual" && !champion_ids.length) return { error: "Marque quem é o campeão." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("championships")
    .update({ decided_by, final_game_id: finalGame || null, champion_ids })
    .eq("id", str(fd, "championship_id"))
    .eq("group_id", str(fd, "group_id"));
  if (error) return { error: "Não deu para salvar. Se ainda não rodou a atualização do banco da final, rode antes." };
  refresh();
  return { ok: true };
}

/** Põe no jogo final os melhores de cada turno: um time com os do 1º turno, outro com os do 2º. */
export async function buildFinalTeams(fd: FormData) {
  const groupId = str(fd, "group_id");
  const { supabase, group, members, isOrganizer } = await getGroupContext(groupId);
  if (!isOrganizer) return;
  const [{ data: list }, { data: games }] = await Promise.all([
    supabase.from("championships").select("*").eq("group_id", groupId).returns<Championship[]>(),
    supabase
      .from("games")
      .select("*, attendances(member_id, going)")
      .eq("group_id", groupId)
      .not("scores", "is", null)
      .returns<ResultGame[]>(),
  ]);
  const played = (games ?? []).filter((g) => !g.canceled_at);
  const champ = (list ?? []).find((c) => c.id === str(fd, "championship_id"));
  if (!champ?.final_game_id) return;
  const turns = turnsOf(champ, list ?? []);
  if (turns.length < 2) return;
  const byId = new Map(members.map((m) => [m.id, m]));
  const nameOf = (id: string, fallback: string) => byId.get(id)?.name ?? fallback;
  const finals = finalGameIds(list ?? []);
  const noGuests = withoutGuests(played, new Set(members.filter((m) => m.guest).map((m) => m.id)));
  const [first, second] = turns.map((t) => standings(tableGames(noGuests, t, finals), nameOf).players);
  const ids = finalTeamIds(first, second, group.players_per_team);
  const sport = sportOf(group.sport);
  const teams = turns.map((t, i) => ({
    name: t.name.slice(0, 30),
    players: ids[i]
      .map((id) => byId.get(id))
      .filter((m): m is Member => !!m)
      .map((m) => ({ member_id: m.id, name: m.name, position: positionOf(sport, m.position) })),
  }));
  await supabase.from("games").update({ teams }).eq("id", champ.final_game_id).eq("group_id", groupId);
  refresh();
}

export async function deleteChampionship(fd: FormData) {
  const supabase = await createClient();
  await supabase.from("championships").delete().eq("id", str(fd, "championship_id")).eq("group_id", str(fd, "group_id"));
  refresh();
}

// ---------------------------------------------------------------------------
// Amistosos: jogos contra outros times
// ---------------------------------------------------------------------------

export type MatchState = { ok?: boolean; error?: string };

/** Marca um amistoso (ou muda, com match_id): data, adversário, local e contato de lá. */
export async function saveMatch(_prev: MatchState, fd: FormData): Promise<MatchState> {
  const groupId = str(fd, "group_id");
  const id = str(fd, "match_id");
  const opponent = str(fd, "opponent").slice(0, 60);
  const starts_at = brazilDateTime(str(fd, "day"), str(fd, "time"));
  if (!opponent) return { error: "Coloque o nome do time adversário." };
  if (!starts_at) return { error: "Escolha o dia e o horário do jogo." };
  const fields = {
    opponent,
    starts_at,
    location: str(fd, "location").slice(0, 120),
    contact_name: str(fd, "contact_name").slice(0, 60),
    contact_phone: str(fd, "contact_phone").slice(0, 30),
    notes: str(fd, "notes").slice(0, 280),
  };
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("matches").update(fields).eq("id", id).eq("group_id", groupId)
    : await supabase.from("matches").insert({ group_id: groupId, ...fields });
  if (error) return { error: "Não deu para salvar. Se a assinatura venceu, o grupo está só leitura." };
  const billingStart = str(fd, "billing_start");
  if (fd.has("billing_start") && (!billingStart || isMonth(billingStart))) {
    // À parte: sem a migração 20261031000000 a coluna não existe e o resto já foi salvo.
    const { error: billingError } = await supabase.from("groups").update({ billing_start: billingStart || null }).eq("id", groupId);
    if (billingError) return { error: "Salvo, menos o início da cobrança: falta rodar a atualização do banco." };
  }
  if (fd.has("game_format")) {
    // À parte: sem a migração 20261126000000 as colunas não existem e o resto já foi salvo.
    const { error: formatError } = await supabase
      .from("groups")
      .update({ game_format: formatOf(str(fd, "game_format")), round_goals: roundGoalsOf(str(fd, "round_goals")) })
      .eq("id", groupId);
    if (formatError) return { error: "Salvo, menos o formato do jogo: falta rodar a atualização do banco." };
  }
  refresh();
  return { ok: true };
}

/** Placar do amistoso; os dois campos vazios apagam o placar. */
export async function saveMatchScore(fd: FormData) {
  const ours = str(fd, "our_score");
  const theirs = str(fd, "their_score");
  const both = ours !== "" && theirs !== "";
  const supabase = await createClient();
  await supabase
    .from("matches")
    .update({
      our_score: both ? clampInt(ours, 0, 99, 0) : null,
      their_score: both ? clampInt(theirs, 0, 99, 0) : null,
    })
    .eq("id", str(fd, "match_id"))
    .eq("group_id", str(fd, "group_id"));
  refresh();
}

export async function deleteMatch(fd: FormData) {
  const supabase = await createClient();
  await supabase.from("matches").delete().eq("id", str(fd, "match_id")).eq("group_id", str(fd, "group_id"));
  refresh();
}

// ---------------------------------------------------------------------------
// Financeiro
// ---------------------------------------------------------------------------

export async function togglePayment(fd: FormData) {
  const groupId = str(fd, "group_id");
  const supabase = await createClient();

  const paymentId = str(fd, "payment_id");
  if (paymentId) {
    await supabase.from("payments").delete().eq("id", paymentId).eq("group_id", groupId);
  } else {
    const kind = str(fd, "kind") === "avulso" ? "avulso" : "mensal";
    // O valor vem do campo (pode ter multa ou desconto); vazio usa o valor padrão.
    const typed = str(fd, "amount");
    const payment = {
      group_id: groupId,
      member_id: str(fd, "member_id"),
      kind,
      month: kind === "mensal" ? str(fd, "month") : null,
      game_id: kind === "avulso" ? str(fd, "game_id") : null,
      amount_cents: typed ? parseMoney(typed) : Number.parseInt(str(fd, "amount_cents"), 10) || 0,
    };
    const note = str(fd, "note").slice(0, 60);
    const { error } = await supabase.from("payments").insert({ ...payment, note });
    // Banco ainda sem a coluna "note" (migração de 18/10 não rodada): registra sem a observação.
    if (error?.message.includes("note")) await supabase.from("payments").insert(payment);
  }
  refresh();
}

/** Saldo do caixa antes de começar a usar o app; aceita negativo ("-50"). */
export async function setCashStart(fd: FormData) {
  const typed = str(fd, "cash_start");
  // O teclado numérico do iPhone não tem o sinal de menos: a escolha "estava devendo" faz o papel dele.
  const negative = typed.startsWith("-") || str(fd, "cash_sign") === "-";
  const cents = parseMoney(typed) * (negative ? -1 : 1);
  const supabase = await createClient();
  await supabase.from("groups").update({ cash_start_cents: cents }).eq("id", str(fd, "group_id"));
  refresh();
}

/** Mês em que a cobrança começa (AAAA-MM-01), ou vazio para cobrar desde sempre. */
export async function setBillingStart(fd: FormData) {
  const month = str(fd, "billing_start");
  if (month && !isMonth(month)) return;
  const supabase = await createClient();
  await supabase.from("groups").update({ billing_start: month || null }).eq("id", str(fd, "group_id"));
  refresh();
}

export async function addExpense(fd: FormData) {
  const month = str(fd, "month");
  const description = str(fd, "description").slice(0, 80);
  const amount_cents = parseMoney(str(fd, "amount"));
  if (!isMonth(month) || !description || !amount_cents) return;
  const supabase = await createClient();
  await supabase.from("expenses").insert({ group_id: str(fd, "group_id"), month, description, amount_cents });
  refresh();
}

export async function deleteExpense(fd: FormData) {
  const supabase = await createClient();
  await supabase.from("expenses").delete().eq("id", str(fd, "expense_id")).eq("group_id", str(fd, "group_id"));
  refresh();
}

export async function copyExpenses(fd: FormData) {
  const groupId = str(fd, "group_id");
  const month = str(fd, "month");
  if (!isMonth(month)) return;
  const supabase = await createClient();
  const { data: previous } = await supabase
    .from("expenses")
    .select("description, amount_cents")
    .eq("group_id", groupId)
    .eq("month", addMonths(month, -1))
    .order("created_at");
  if (!previous?.length) return;
  await supabase.from("expenses").insert(previous.map((e) => ({ ...e, group_id: groupId, month })));
  refresh();
}

// ---------------------------------------------------------------------------
// Ajustes
// ---------------------------------------------------------------------------

export type SettingsState = { ok?: boolean; error?: string };

export async function saveSettings(_prev: SettingsState, fd: FormData): Promise<SettingsState> {
  const groupId = str(fd, "group_id");
  const { supabase, isOrganizer } = await getGroupContext(groupId);
  if (!isOrganizer) return { error: "Só o organizador pode mudar os ajustes." };

  const name = str(fd, "name");
  if (name.length < 2) return { error: "O nome precisa ter pelo menos 2 letras." };
  const fields = {
    name: name.slice(0, 60),
    location: str(fd, "location").slice(0, 120),
    weekday: clampInt(str(fd, "weekday"), 0, 6, 4),
    start_time: str(fd, "start_time") || "20:00",
    max_players: clampInt(str(fd, "max_players"), 4, 80, 18),
    players_per_team: clampInt(str(fd, "players_per_team"), 2, 11, 6),
    priority_hours: clampInt(str(fd, "priority_hours"), 0, 168, 24),
    monthly_fee_cents: parseMoney(str(fd, "monthly_fee")),
    single_fee_cents: parseMoney(str(fd, "single_fee")),
    pix_key: str(fd, "pix_key").slice(0, 140),
  };
  const sport = sportOf(str(fd, "sport"));
  const ranking = rankingOf(str(fd, "ranking"));
  let { error } = await supabase
    .from("groups")
    .update({ ...fields, sport, ranking, matches: str(fd, "matches") === "1" })
    .eq("id", groupId);
  // Sem as migrações dos amistosos, da classificação ou das modalidades a coluna não existe: salva o resto.
  if (error) ({ error } = await supabase.from("groups").update({ ...fields, sport, ranking }).eq("id", groupId));
  if (error) ({ error } = await supabase.from("groups").update({ ...fields, sport }).eq("id", groupId));
  if (error) ({ error } = await supabase.from("groups").update(fields).eq("id", groupId));
  if (error) return { error: "Não deu para salvar. Se a assinatura venceu, o grupo está só leitura." };
  const billingStart = str(fd, "billing_start");
  if (fd.has("billing_start") && (!billingStart || isMonth(billingStart))) {
    // À parte: sem a migração 20261031000000 a coluna não existe e o resto já foi salvo.
    const { error: billingError } = await supabase.from("groups").update({ billing_start: billingStart || null }).eq("id", groupId);
    if (billingError) return { error: "Salvo, menos o início da cobrança: falta rodar a atualização do banco." };
  }
  if (fd.has("game_format")) {
    // À parte: sem a migração 20261126000000 as colunas não existem e o resto já foi salvo.
    const { error: formatError } = await supabase
      .from("groups")
      .update({ game_format: formatOf(str(fd, "game_format")), round_goals: roundGoalsOf(str(fd, "round_goals")) })
      .eq("id", groupId);
    if (formatError) return { error: "Salvo, menos o formato do jogo: falta rodar a atualização do banco." };
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Histórico de alterações
// ---------------------------------------------------------------------------

export type UndoState = { error?: string; ok?: boolean };

/** Desfaz uma das 5 alterações mais recentes (o banco confere organizador, limite e conflitos). */
export async function undoChange(_prev: UndoState, fd: FormData): Promise<UndoState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("undo_change", { p_change_id: str(fd, "change_id") });
  if (error) return { error: undoErrorMessage(error.message) };
  refresh();
  return { ok: true };
}

export type UnlinkState = { ok?: boolean; error?: string };

/**
 * Desliga a conta (login) do cadastro do jogador. O histórico fica no cadastro; ele volta a
 * aparecer como "sem conta", no convite, e pode receber um link pessoal novo.
 */
export async function unlinkAccount(_prev: UnlinkState, fd: FormData): Promise<UnlinkState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("unlink_member_account", { p_member_id: str(fd, "member_id") });
  if (error) {
    if (error.message.includes("organizador:")) return { error: "Tire de organizador antes de desligar a conta." };
    return { error: "Não deu para desligar. Se a assinatura venceu, o grupo está só leitura." };
  }
  refresh();
  return { ok: true };
}
