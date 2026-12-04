import Link from "next/link";
import { Badge, Button, Card, Input, LinkButton, Select } from "@/components/ui";
import { ShareButtons } from "@/components/share";
import { SubmitButton } from "@/components/submit";
import { getGroupContext } from "@/lib/groups";
import { splitList, type ListEntry } from "@/lib/attendance";
import { suggestedTeams } from "@/lib/draw";
import { formatGameDate, hasStarted, monthOf, todayInBrazil } from "@/lib/format";
import { guestTeams, withGuestTeams } from "@/lib/fixed-teams";
import { canceledMessage, listMessage, teamNames, teamsMessage } from "@/lib/messages";
import { byPosition, positionInfo, positionOptions, sportOf, type Sport } from "@/lib/sports";
import { isCanceled, type Attendance, type FixedTeam, type Game, type Match, type Member } from "@/lib/types";
import { siteUrl } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import { PushToggle } from "@/components/push-toggle";
import { pushEnabled, VAPID_PUBLIC_KEY } from "@/lib/push";
import { OrganizerPush } from "./organizer-push";
import { GuestForm } from "./guest-form";
import { applyFixedTeams, clearAttendance, clearTeams, drawTeamsAction, movePlayerTeam, removeGuest, setAttendance } from "./actions";
import { plays, regularPlayer } from "@/lib/members";
import { liveOpenForPlayers } from "@/lib/live";
import { mvpVoteOpen } from "@/lib/result";
import { formatOf } from "@/lib/rounds";
import { opponentOf } from "@/lib/matches";
import { OpponentForm } from "./opponent-form";
import { CancelGameForm, RestoreGameForm } from "./cancel-game";
import { BirthdayCard } from "./birthday-card";
import { BirthdayPrompt } from "./birthday-prompt";
import { birthdaysThisWeek } from "@/lib/birthday";

export default async function GamePage({ params, searchParams }: PageProps<"/g/[id]">) {
  const { id } = await params;
  const added = (await searchParams).convidado;
  const supabase = await createClient();
  // O próximo jogo é garantido em paralelo com o carregamento do grupo.
  const [{ group, members, me, isOrganizer, readOnly }, { data: gameId }] = await Promise.all([
    getGroupContext(id),
    supabase.rpc("ensure_next_game", { p_group_id: id }),
  ]);
  const { data: gameRow } = await supabase
    .from("games")
    .select("*, attendances(*)")
    .eq("id", gameId)
    .single<Game & { attendances: Attendance[] }>();
  if (!gameRow) return <Card>Não deu para abrir a lista. Recarregue a página.</Card>;
  const { attendances, ...game } = gameRow;
  const sport = sportOf(group.sport);
  // Contra time de fora: sem sorteio, o jogo é a turma contra o adversário do dia.
  const vsOutside = formatOf(group.game_format) === "fora";
  let opponent = "";
  let knownOpponents: string[] = [];
  if (vsOutside) {
    const { data: matches } = await supabase
      .from("matches")
      .select("starts_at, opponent")
      .eq("group_id", group.id)
      .returns<Pick<Match, "starts_at" | "opponent">[]>();
    opponent = opponentOf(game, matches ?? []);
    knownOpponents = [...new Set((matches ?? []).map((m) => m.opponent.trim()))];
  }
  const [{ data: fixedRows }, { data: recentGames }] = await Promise.all([
    supabase
      .from("fixed_teams")
      .select("name, member_ids")
      .eq("group_id", group.id)
      .eq("month", monthOf(game.starts_at))
      .order("sort")
      .returns<Pick<FixedTeam, "name" | "member_ids">[]>(),
    supabase
      .from("games")
      .select("*")
      .eq("group_id", group.id)
      .lte("starts_at", new Date().toISOString())
      .order("starts_at", { ascending: false })
      .limit(5)
      .returns<Game[]>(),
  ]);
  // Último jogo que aconteceu (jogo cancelado não tem placar para ver).
  const lastGame = (recentGames ?? []).find((g) => !isCanceled(g));
  // Votação do craque aberta e eu joguei sem votar: o card do último jogo chama para votar.
  let voteNudge = false;
  if (lastGame && me && !readOnly && mvpVoteOpen(lastGame.starts_at)) {
    const [{ data: mine }, { data: myVote, error: voteError }] = await Promise.all([
      supabase.from("attendances").select("going").eq("game_id", lastGame.id).eq("member_id", me.id).maybeSingle<{ going: boolean }>(),
      supabase.from("game_mvp_votes").select("voted_id").eq("game_id", lastGame.id).eq("voter_id", me.id).maybeSingle(),
    ]);
    voteNudge = !!mine?.going && !voteError && !myVote;
  }

  const list = splitList(attendances ?? [], members, group.max_players, game.starts_at, group.priority_hours);
  const answered = new Set((attendances ?? []).map((a) => a.member_id));
  const pending = members.filter((m) => regularPlayer(m) && !answered.has(m.id));
  // Sócios: não são chamados, mas o organizador pode chamar para um jogo.
  const socios = members.filter((m) => m.active && !plays(m));
  // Convidados que estão na lista deste jogo (confirmados ou na espera).
  const guests = [...list.confirmed, ...list.waitlist].filter((e) => e.member.guest).map((e) => e.member);
  const myIndex = me ? list.confirmed.findIndex((e) => e.member.id === me.id) : -1;
  const myWait = me ? list.waitlist.findIndex((e) => e.member.id === me.id) : -1;
  const myOut = me ? list.out.some((m) => m.id === me.id) : false;
  const origin = await siteUrl();
  const push = pushEnabled();
  const fixedTeams = isOrganizer && !readOnly ? (fixedRows?.length ?? 0) : 0;
  // Times fixos do mês com os convidados deste jogo no time escolhido para eles (só neste jogo).
  const fixedWithGuests = withGuestTeams(fixedRows ?? [], guestTeams(attendances ?? [], members));
  // Na lista mandada no WhatsApp, cada confirmado aparece com o time dele:
  // os times do jogo (sorteados ou aplicados) ou, se ainda não tiver, os times fixos do mês.
  const teamOf = teamNames(
    game.teams?.map((t) => ({ name: t.name, member_ids: t.players.map((p) => p.member_id) })) ?? fixedWithGuests,
  );

  const drawnIds = new Set(game.teams?.flatMap((t) => t.players.map((p) => p.member_id)) ?? []);
  const listChanged =
    !!game.teams &&
    (drawnIds.size !== list.confirmed.length || list.confirmed.some((e) => !drawnIds.has(e.member.id)));

  const hidden = (memberId: string) => (
    <>
      <input type="hidden" name="group_id" value={group.id} />
      <input type="hidden" name="game_id" value={game.id} />
      <input type="hidden" name="member_id" value={memberId} />
    </>
  );

  // Semana de aniversário: card na aba Jogo (o aviso no celular sai no dia, pela rotina diária).
  const birthdays = birthdaysThisWeek(members, todayInBrazil());
  const birthdayCard = <BirthdayCard entries={birthdays} me={me} groupName={group.name} />;
  // Convite para colocar o próprio aniversário (null = migração rodada e ainda não informou).
  const birthdayPrompt = me && !me.guest && me.birth_day === null && <BirthdayPrompt groupId={group.id} />;

  const lastGameCard = lastGame && (
    <Link
      href={`/g/${group.id}/jogos/${lastGame.id}${voteNudge ? "#craque" : ""}`}
      className={`flex items-center justify-between gap-2 rounded-2xl p-4 text-sm shadow-sm ring-1 ${
        voteNudge ? "bg-amber-50 ring-amber-200" : "bg-surface ring-black/5"
      }`}
    >
      <span>
        <span className="block text-xs font-semibold uppercase tracking-wide text-pitch-700">Último jogo</span>
        {formatGameDate(lastGame.starts_at)}
        {lastGame.teams && lastGame.scores?.length
          ? ` · ${lastGame.teams.map((t, i) => `${t.name} ${lastGame.scores?.[i] ?? 0}`).join(" × ")}`
          : ""}
      </span>
      <span className={`whitespace-nowrap font-semibold ${voteNudge ? "text-amber-900" : "text-pitch-700"}`}>
        {voteNudge ? "⭐ Votar no craque ›" : "Placar e craque ›"}
      </span>
    </Link>
  );

  if (isCanceled(game)) {
    return (
      <div className="space-y-4">
        <Card className="space-y-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-red-700">Jogo cancelado</p>
            <p className="text-lg font-bold">{formatGameDate(game.starts_at)}</p>
            {vsOutside && opponent && <p className="text-sm font-semibold text-pitch-900">x {opponent}</p>}
          </div>
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-900">
            ❌ Este jogo foi cancelado{game.cancel_reason ? `: ${game.cancel_reason.replace(/\.$/, "")}.` : "."} A lista
            está fechada e o jogo não conta na tabela. A lista do próximo jogo abre depois do horário deste.
          </p>
          {isOrganizer && (
            <ShareButtons
              label="Avisar no WhatsApp"
              text={canceledMessage(group.name, game.starts_at, game.cancel_reason ?? "", `${origin}/g/${group.id}`)}
            />
          )}
          {isOrganizer && !readOnly && <RestoreGameForm groupId={group.id} gameId={game.id} push={push} />}
        </Card>
        {birthdayCard}
        {lastGameCard}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {typeof added === "string" && added && (
        <p className="rounded-xl bg-pitch-50 px-3 py-2 text-sm text-pitch-900">
          {added} entrou como convidado neste jogo ✅
        </p>
      )}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-pitch-700">Próximo jogo</p>
            <p className="text-lg font-bold">{formatGameDate(game.starts_at)}</p>
            {vsOutside && opponent && <p className="text-sm font-semibold text-pitch-900">x {opponent}</p>}
          </div>
          <Badge tone={list.confirmed.length >= group.max_players ? "amber" : "green"}>
            {list.confirmed.length}/{group.max_players}
          </Badge>
        </div>

        {me && !readOnly && hasStarted(game.starts_at) && (isOrganizer || liveOpenForPlayers(game.starts_at)) && (
          <LinkButton href={`/g/${group.id}/jogos/${game.id}#ao-vivo`} className="w-full">
            ⚽ Jogo rolando: marcar gols ao vivo
          </LinkButton>
        )}

        {me && !plays(me) && (
          <p className="text-sm text-neutral-600">
            {myIndex >= 0 || myWait >= 0
              ? "O organizador te chamou para este jogo. Você está na lista."
              : "Você está como sócio: paga a mensalidade e o organizador te chama quando faltar gente."}
          </p>
        )}

        {me && plays(me) && (
          <div className="space-y-2">
            <p className="text-sm text-neutral-700">
              {myIndex >= 0
                ? `Você está confirmado (${myIndex + 1}º da lista).`
                : myWait >= 0
                  ? `Você está na lista de espera (${myWait + 1}º).`
                  : myOut
                    ? "Você avisou que não vai."
                    : "Você vai?"}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <form action={setAttendance}>
                {hidden(me.id)}
                <input type="hidden" name="going" value="1" />
                <SubmitButton className="w-full" disabled={readOnly || myIndex >= 0 || myWait >= 0} pendingText="…">
                  Vou ✅
                </SubmitButton>
              </form>
              <form action={setAttendance}>
                {hidden(me.id)}
                <input type="hidden" name="going" value="0" />
                <SubmitButton variant="secondary" className="w-full" disabled={readOnly || myOut} pendingText="…">
                  Não vou
                </SubmitButton>
              </form>
            </div>
          </div>
        )}
      </Card>

      {me && plays(me) && push && <PushToggle publicKey={VAPID_PUBLIC_KEY} variant="prompt" />}

      {birthdayCard}
      {birthdayPrompt}

      {lastGameCard}

      <Card className="space-y-3">
        <h2 className="font-semibold">Confirmados</h2>
        <PlayerList entries={list.confirmed} sport={sport} empty="Ninguém confirmou ainda." />
        {list.waitlist.length > 0 && (
          <>
            <h2 className="pt-2 font-semibold">Lista de espera</h2>
            <PlayerList entries={list.waitlist} sport={sport} />
          </>
        )}
        {list.out.length > 0 && (
          <p className="text-sm text-neutral-500">Não vão: {list.out.map((m) => m.name).join(", ")}</p>
        )}
        <ShareButtons
          label="Mandar lista no WhatsApp"
          text={listMessage(group.name, game.starts_at, list.confirmed, list.waitlist, list.out, group.max_players, `${origin}/g/${group.id}`, sport, teamOf)}
        />
      </Card>

      {isOrganizer && !readOnly && (
        <Card>
          <details>
            <summary className="cursor-pointer font-semibold">Marcar presença de outros jogadores</summary>
            <ul className="mt-3 divide-y divide-neutral-100">
              {members
                .filter(regularPlayer)
                .map((m) => (
                  <AttendanceRow
                    key={m.id}
                    member={m}
                    status={
                      list.confirmed.some((e) => e.member.id === m.id) || list.waitlist.some((e) => e.member.id === m.id)
                        ? "in"
                        : list.out.some((o) => o.id === m.id)
                          ? "out"
                          : "none"
                    }
                    hidden={hidden(m.id)}
                  />
                ))}
            </ul>
            {pending.length > 0 && (
              <p className="mt-3 text-xs text-neutral-500">Ainda não responderam: {pending.map((m) => m.name).join(", ")}</p>
            )}
            {socios.length > 0 && (
              <>
                <p className="mt-4 text-sm font-semibold">Sócios</p>
                <p className="text-xs text-neutral-500">
                  Eles não são chamados toda semana. Faltou gente? Marque “Vai” para o sócio entrar neste jogo.
                </p>
                <ul className="mt-1 divide-y divide-neutral-100">
                  {socios.map((m) => (
                    <AttendanceRow
                      key={m.id}
                      member={m}
                      status={
                        list.confirmed.some((e) => e.member.id === m.id) || list.waitlist.some((e) => e.member.id === m.id)
                          ? "in"
                          : list.out.some((o) => o.id === m.id)
                            ? "out"
                            : "none"
                      }
                      hidden={hidden(m.id)}
                    />
                  ))}
                </ul>
              </>
            )}
          </details>
        </Card>
      )}

      {isOrganizer && !readOnly && (
        <Card>
          <details open={guests.length > 0}>
            <summary className="cursor-pointer font-semibold">
              Adicionar convidado{guests.length > 0 && ` (${guests.length})`}
            </summary>
            <p className="mt-2 text-sm text-neutral-600">
              Vai faltar gente? Ponha um convidado só neste jogo. Ele entra na lista, no sorteio e na mensagem do
              WhatsApp, mas não vira jogador do grupo e não paga nada.
            </p>
            {guests.length > 0 && (
              <ul className="mt-3 divide-y divide-neutral-100">
                {guests.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      {m.name}
                      {teamOf.get(m.id) && <span className="text-neutral-400"> · {teamOf.get(m.id)}</span>}
                    </span>
                    <form action={removeGuest}>
                      {hidden(m.id)}
                      <Button variant="ghost" className="px-3 py-1.5">
                        Tirar
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 border-t border-neutral-100 pt-3">
              <GuestForm
                groupId={group.id}
                gameId={game.id}
                positions={positionOptions(sport)}
                teams={
                  game.teams?.map((t) => ({ name: t.name, count: t.players.length })) ??
                  fixedWithGuests.map((t) => ({ name: t.name, count: t.member_ids.length }))
                }
                fixed={!game.teams}
              />
            </div>
          </details>
        </Card>
      )}

      {isOrganizer && !readOnly && push && <OrganizerPush groupId={group.id} gameId={game.id} pending={pending.filter((m) => m.user_id).length} />}

      {isOrganizer && !readOnly && <CancelGameForm groupId={group.id} gameId={game.id} push={push} />}

      {vsOutside ? (
        <Card className="space-y-3">
          <h2 className="font-semibold">Adversário</h2>
          <p className="text-sm text-neutral-600">
            {opponent
              ? `Jogo contra ${opponent}. Quem confirmou joga pela ${group.name}; depois é só marcar os gols no Resultado.`
              : isOrganizer
                ? "Escreva contra quem é o jogo. Se marcou o amistoso na aba Amistosos para o mesmo dia, ele aparece aqui sozinho."
                : "O organizador ainda não disse contra quem é o jogo."}
          </p>
          {isOrganizer && !readOnly && <OpponentForm groupId={group.id} gameId={game.id} opponent={opponent} suggestions={knownOpponents} />}
        </Card>
      ) : (
      <Card className="space-y-3">
        <h2 className="font-semibold">Times</h2>
        {game.teams ? (
          <>
            {listChanged && isOrganizer && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">A lista mudou depois do sorteio. Sorteie de novo.</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {game.teams.map((t) => (
                <div key={t.name} className="rounded-xl bg-pitch-50 p-3">
                  <p className="font-semibold text-pitch-900">{t.name}</p>
                  <ul className="mt-1 text-sm">
                    {[...t.players].sort(byPosition(sport)).map((p) => (
                      <li key={p.member_id}>
                        {p.position === "goleiro" && sport !== "volei" ? "🧤 " : "• "}
                        {p.name}
                        <PositionTag sport={sport} position={p.position} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <ShareButtons label="Mandar times no WhatsApp" text={teamsMessage(group.name, game.starts_at, game.teams, sport)} />
            {isOrganizer && !readOnly && game.teams.length > 1 && (
              <details className="border-t border-neutral-100 pt-3">
                <summary className="cursor-pointer text-sm font-semibold">Trocar jogador de time</summary>
                <p className="mt-1 text-xs text-neutral-500">
                  Acerte o sorteio à mão, por exemplo para pôr o goleiro no time que ficou sem. Depois mande os times de novo no WhatsApp.
                </p>
                <ul className="mt-2 divide-y divide-neutral-100 text-sm">
                  {game.teams.flatMap((t, ti) =>
                    [...t.players].sort(byPosition(sport)).map((p) => (
                      <li key={`${p.member_id}-${ti}`} className="flex items-center justify-between gap-2 py-1.5">
                        <span className="min-w-0 truncate">
                          {p.position === "goleiro" && sport !== "volei" ? "🧤 " : ""}
                          {p.name}
                        </span>
                        <form action={movePlayerTeam} className="flex shrink-0 items-center gap-1">
                          {hidden(p.member_id)}
                          <Select name="team" defaultValue={ti} className="w-32 px-2 py-1.5 text-sm" aria-label={`Time de ${p.name}`}>
                            {game.teams?.map((o, oi) => (
                              <option key={o.name} value={oi}>
                                {o.name}
                              </option>
                            ))}
                          </Select>
                          <SubmitButton variant="secondary" className="px-3 py-1.5" pendingText="…">
                            OK
                          </SubmitButton>
                        </form>
                      </li>
                    )),
                  )}
                </ul>
              </details>
            )}
          </>
        ) : (
          <p className="text-sm text-neutral-600">
            {isOrganizer ? "Quando a lista fechar, sorteie os times aqui." : "O organizador ainda não sorteou os times."}
          </p>
        )}

        {isOrganizer && !readOnly && (
          <form action={drawTeamsAction} className="flex flex-wrap items-end gap-2 border-t border-neutral-100 pt-3">
            <input type="hidden" name="group_id" value={group.id} />
            <input type="hidden" name="game_id" value={game.id} />
            <label className="text-sm">
              <span className="block text-neutral-600">Times</span>
              <Input
                name="teams"
                type="number"
                min={2}
                max={8}
                defaultValue={suggestedTeams(list.confirmed.length, group.players_per_team)}
                className="w-20"
              />
            </label>
            <SubmitButton pendingText="Sorteando…" disabled={list.confirmed.length < 2}>
              {game.teams ? "Sortear de novo" : "Sortear times"}
            </SubmitButton>
            {!!fixedTeams && (
              <Button variant="secondary" formAction={applyFixedTeams} disabled={list.confirmed.length < 2}>
                Usar times fixos
              </Button>
            )}
            {game.teams && (
              <Button variant="ghost" formAction={clearTeams}>
                Apagar sorteio
              </Button>
            )}
            <p className="w-full text-xs text-neutral-500">
              Equilibra pelo nível e pela posição. Para separar jogadores que não podem cair juntos, use{" "}
              <Link href={`/g/${group.id}/jogadores`} className="underline">
                Jogadores › Regras do sorteio
              </Link>
              .
            </p>
          </form>
        )}
      </Card>
      )}
    </div>
  );
}

/** Sigla da posição (ZAG, PIV…); o goleiro já aparece com 🧤. */
function PositionTag({ sport, position }: { sport: Sport; position: string }) {
  const info = positionInfo(sport, position);
  if (!info || info.value === "goleiro") return null;
  return (
    <span className="ml-1 text-xs text-neutral-500" title={info.label}>
      {info.short}
    </span>
  );
}

function PlayerList({ entries, sport, empty }: { entries: ListEntry[]; sport: Sport; empty?: string }) {
  if (entries.length === 0) return <p className="text-sm text-neutral-500">{empty}</p>;
  return (
    <ol className="space-y-1 text-sm">
      {entries.map((e, i) => (
        <li key={e.member.id} className="flex items-center gap-2">
          <span className="w-6 text-right text-neutral-400">{i + 1}.</span>
          <span>{e.member.name}</span>
          {positionInfo(sport, e.member.position)?.value === "goleiro" && <span title="Goleiro">🧤</span>}
          <PositionTag sport={sport} position={e.member.position} />
          {e.member.kind === "mensalista" && <Badge>mensalista</Badge>}
          {e.member.guest && <Badge tone="amber">convidado</Badge>}
          {!plays(e.member) && <Badge tone="green">sócio</Badge>}
        </li>
      ))}
    </ol>
  );
}

function AttendanceRow({
  member,
  status,
  hidden,
}: {
  member: Member;
  status: "in" | "out" | "none";
  hidden: React.ReactNode;
}) {
  return (
    <li className="flex items-center justify-between gap-2 py-2 text-sm">
      <span>
        {member.name}
        {status === "in" && " ✅"}
        {status === "out" && " ❌"}
      </span>
      <form action={setAttendance} className="flex gap-1">
        {hidden}
        <Button name="going" value="1" variant={status === "in" ? "primary" : "secondary"} className="px-3 py-1.5" disabled={status === "in"}>
          Vai
        </Button>
        <Button name="going" value="0" variant="secondary" className="px-3 py-1.5" disabled={status === "out"}>
          Não
        </Button>
        {status !== "none" && (
          <Button formAction={clearAttendance} variant="ghost" className="px-2 py-1.5" title="Limpar resposta">
            ↺
          </Button>
        )}
      </form>
    </li>
  );
}
