import { bestPlayer, mvpWinners } from "./result";
import {
  championshipChampions,
  monthlyChampions,
  recentForm,
  standings,
  type Championship,
  type Outcome,
  type ResultGame,
} from "./standings";
import { todayInBrazil } from "./format";

// Card do jogador: números de verdade que o app já registra (jogos, vitórias, gols,
// vezes craque, nota média, títulos), no visual escuro com a cor e o escudo da pelada.
// O nível em estrelas fica de fora: só o organizador vê.

/** Período dos números do card: este ano, este mês ou desde o começo. */
export type CardPeriod = "ano" | "mes" | "tudo";

export const CARD_PERIODS: { value: CardPeriod; label: string }[] = [
  { value: "ano", label: "Este ano" },
  { value: "mes", label: "Este mês" },
  { value: "tudo", label: "Desde sempre" },
];

export function periodOf(value: unknown): CardPeriod {
  return value === "mes" || value === "tudo" ? value : "ano";
}

/** Título curto do período, para o card: "Temporada 2026", "Dezembro 2026", "Desde sempre". */
export function periodTitle(period: CardPeriod, today = todayInBrazil()): string {
  if (period === "tudo") return "Desde sempre";
  const year = today.slice(0, 4);
  if (period === "ano") return `Temporada ${year}`;
  const month = new Date(`${today.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${year}`;
}

/** O dia (AAAA-MM-DD, fuso de São Paulo) está dentro do período? */
export function inPeriod(day: string, period: CardPeriod, today = todayInBrazil()): boolean {
  if (period === "tudo") return true;
  if (period === "ano") return day.slice(0, 4) === today.slice(0, 4);
  return day.slice(0, 7) === today.slice(0, 7);
}

/** Votos e notas de um jogo com a votação já fechada (RPC group_vote_results). */
export type VoteResult = {
  game_id: string;
  starts_at: string;
  member_id: string;
  mvp_votes: number;
  rating_avg: number | string | null;
  rating_votes: number;
};

export type CardStats = {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  /** Vitórias sobre jogos (0 a 100). */
  winPct: number;
  goals: number;
  /** Jogos em que foi o craque (mais votado; sem votos, a maior nota). */
  mvp: number;
  /** Média das notas recebidas (média das médias de cada jogo), ou null sem notas. */
  rating: number | null;
  titles: number;
  form: Outcome[];
};

/** Craques de cada jogo: os mais votados; se ninguém votou, a maior nota (com 2 notas ou mais). */
export function craquesByGame(results: VoteResult[]): Map<string, { starts_at: string; ids: string[] }> {
  const byGame = new Map<string, VoteResult[]>();
  for (const r of results) byGame.set(r.game_id, [...(byGame.get(r.game_id) ?? []), r]);
  const out = new Map<string, { starts_at: string; ids: string[] }>();
  for (const [gameId, rows] of byGame) {
    const winners = mvpWinners(rows.map((r) => ({ member_id: r.member_id, votes: r.mvp_votes })));
    let ids = winners.map((w) => w.member_id);
    if (!ids.length) {
      const best = bestPlayer(
        rows.filter((r) => r.rating_avg != null).map((r) => ({ member_id: r.member_id, average: Number(r.rating_avg), votes: r.rating_votes })),
      );
      ids = best ? [best.member_id] : [];
    }
    if (ids.length) out.set(gameId, { starts_at: rows[0].starts_at, ids });
  }
  return out;
}

const dayOf = (iso: string) => todayInBrazil(new Date(iso));

/**
 * Números do jogador no período. `games` são os jogos com placar (sem convidados),
 * `votes` os votos e notas dos jogos com votação fechada, `championships` os campeonatos do grupo.
 */
export function cardStats(input: {
  memberId: string;
  period: CardPeriod;
  games: ResultGame[];
  votes: VoteResult[];
  championships: Championship[];
  fixedNames?: (month: string) => Set<string>;
  today?: string;
}): CardStats {
  const { memberId, period, games, votes, championships } = input;
  const today = input.today ?? todayInBrazil();
  const nameOf = (_id: string, fallback: string) => fallback;
  const inside = games.filter((g) => inPeriod(dayOf(g.starts_at), period, today));
  const row = standings(inside, nameOf, input.fixedNames).players.find((r) => r.key === memberId);

  let goals = 0;
  for (const g of inside) for (const s of g.game_goals ?? []) if (s.member_id === memberId) goals += s.goals;

  let mvp = 0;
  for (const c of craquesByGame(votes).values()) {
    if (c.ids.includes(memberId) && inPeriod(dayOf(c.starts_at), period, today)) mvp++;
  }

  const ratings = votes
    .filter((v) => v.member_id === memberId && v.rating_avg != null && v.rating_votes > 0 && inPeriod(dayOf(v.starts_at), period, today))
    .map((v) => Number(v.rating_avg));
  const rating = ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null;

  // Títulos: campeão do mês (meses que já acabaram) e campeonatos encerrados, contados no período em que terminaram.
  let titles = 0;
  for (const t of monthlyChampions(games, today, nameOf, input.fixedNames)) {
    if (t.players.some((p) => p.key === memberId) && inPeriod(`${t.key.slice(0, 7)}-01`, period, today)) titles++;
  }
  const endOf = new Map(championships.map((c) => [c.id, c.ends_on]));
  for (const t of championshipChampions(championships, games, today, nameOf)) {
    if (t.players.some((p) => p.key === memberId) && inPeriod(endOf.get(t.key) ?? today, period, today)) titles++;
  }

  const played = row?.played ?? 0;
  return {
    played,
    wins: row?.wins ?? 0,
    draws: row?.draws ?? 0,
    losses: row?.losses ?? 0,
    winPct: played ? Math.round(((row?.wins ?? 0) / played) * 100) : 0,
    goals,
    mvp,
    rating,
    titles,
    form: row ? recentForm(row) : [],
  };
}

/** Nota com vírgula ("7,8"); sem nota, um traço. */
export const formatRating = (r: number | null) => (r == null ? "–" : r.toFixed(1).replace(".", ","));

/** Cores de destaque que o organizador pode escolher (a primeira é o padrão). */
export const ACCENT_COLORS: { value: string; label: string }[] = [
  { value: "#facc15", label: "Amarelo" },
  { value: "#22c55e", label: "Verde" },
  { value: "#3b82f6", label: "Azul" },
  { value: "#ef4444", label: "Vermelho" },
  { value: "#f97316", label: "Laranja" },
  { value: "#a855f7", label: "Roxo" },
  { value: "#ec4899", label: "Rosa" },
  { value: "#06b6d4", label: "Azul-claro" },
  { value: "#e5e7eb", label: "Branco" },
];

export const DEFAULT_ACCENT = ACCENT_COLORS[0].value;

/** Cor salva no grupo, se for válida; senão o amarelo. */
export function accentOf(value: string | null | undefined): string {
  return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : DEFAULT_ACCENT;
}

/** Iniciais para o escudo padrão (grupo sem escudo): "Amigos da Bola FC" -> "ABF". */
export function initials(name: string, max = 3): string {
  const skip = new Set(["da", "de", "do", "das", "dos", "e", "a", "o"]);
  const words = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w && !skip.has(w.toLowerCase()));
  const letters = words.map((w) => w[0].toUpperCase()).join("");
  return (letters || name.trim().slice(0, 1).toUpperCase() || "?").slice(0, max);
}

/** Número da camisa digitado: 0 a 99, ou null se vazio/inválido. */
export function parseShirtNumber(value: unknown): number | null {
  const s = String(value ?? "").trim();
  if (!/^\d{1,2}$/.test(s)) return null;
  return Number(s);
}
