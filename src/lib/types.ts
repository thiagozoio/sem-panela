import type { Position, Sport } from "./sports";
import type { RankingMode } from "./standings";

export type { Position, Sport };
/** Sócio: paga a mensalidade, mas não joga as peladas (antes da migração 20261103000000 não existe). */
export type MemberKind = "mensalista" | "avulso" | "socio";

export type Group = {
  id: string;
  name: string;
  location: string;
  weekday: number;
  start_time: string;
  max_players: number;
  players_per_team: number;
  priority_hours: number;
  monthly_fee_cents: number;
  single_fee_cents: number;
  pix_key: string;
  invite_code: string;
  owner_id: string;
  paid_until: string;
  cash_start_cents: number;
  /** Modalidade; define as posições. Antes da migração 20261019120000 vem vazio. */
  sport?: Sport;
  /** Classificação ligada pelo organizador. Antes da migração 20261019180000 vem vazio. */
  ranking?: RankingMode;
  /** Aba de amistosos (jogos contra outros times). Antes da migração 20261020000000 vem vazio. */
  matches?: boolean;
  /** Mês (AAAA-MM-01) em que a cobrança pelo app começa; vazio = desde sempre. Antes da migração 20261031000000 vem vazio. */
  billing_start?: string | null;
  /** Formato do jogo no dia (ver src/lib/rounds.ts). Antes da migração 20261126000000 vem vazio (jogo único). */
  game_format?: string;
  /** Gols para acabar uma partida do dia; vazio = sem limite. */
  round_goals?: number | null;
  /** Escudo (URL pública no Storage) e cor de destaque do card. Antes da migração 20261227000000 vêm vazios. */
  crest_url?: string | null;
  accent_color?: string | null;
  created_at: string;
};

export type Member = {
  id: string;
  group_id: string;
  user_id: string | null;
  name: string;
  position: Position;
  /** Vem de member_skills; só o organizador recebe o valor real (padrão 3). */
  skill: number;
  /** Vem de member_contacts; só o organizador recebe (vazio para os outros). */
  phone: string;
  kind: MemberKind;
  is_organizer: boolean;
  active: boolean;
  /** Isento: joga sem pagar, fica fora da cobrança. Antes da migração 20261031000000 vem vazio. */
  exempt?: boolean;
  /** Convidado de um jogo só: fica fora de Jogadores e dos pendentes. Antes da migração 20261103000000 vem vazio. */
  guest?: boolean;
  /** Aniversário (só dia e mês). Antes da migração 20261130000000 vem vazio. */
  birth_day?: number | null;
  birth_month?: number | null;
  /** Número da camisa e foto do card do jogador. Antes da migração 20261227000000 vêm vazios. */
  shirt_number?: number | null;
  photo_url?: string | null;
  created_at: string;
};

export type TeamPlayer = { member_id: string; name: string; position: Position };
export type Team = { name: string; players: TeamPlayer[] };

export type Game = {
  id: string;
  group_id: string;
  starts_at: string;
  teams: Team[] | null;
  /** Gols de cada time, na mesma ordem de `teams`. */
  scores: number[] | null;
  /** Adversário do dia (formato "contra time de fora"). Antes da migração 20261126000000 vem vazio. */
  opponent?: string | null;
  /** Jogo cancelado pelo organizador. Antes da migração 20261127000000 vem vazio. */
  canceled_at?: string | null;
  cancel_reason?: string | null;
};

/** Jogo cancelado: fica fora da tabela, da presença e do financeiro. */
export const isCanceled = (game: Pick<Game, "canceled_at">) => !!game.canceled_at;

/** own_goals: gols contra (sem a migração 20261106120000 não vem do banco). */
export type GameGoal = { game_id: string; member_id: string; goals: number; own_goals?: number };
export type RatingSummary = { member_id: string; average: number; votes: number };
export type MvpSummary = { member_id: string; votes: number };

export type Attendance = {
  game_id: string;
  member_id: string;
  going: boolean;
  confirmed_at: string;
  /** Time escolhido para um convidado neste jogo, antes do sorteio. */
  team?: string | null;
};

export type Payment = {
  id: string;
  group_id: string;
  member_id: string;
  kind: "mensal" | "avulso";
  month: string | null;
  game_id: string | null;
  amount_cents: number;
  note: string;
  paid_at: string;
};

export type FixedTeam = {
  id: string;
  group_id: string;
  month: string;
  name: string;
  sort: number;
  member_ids: string[];
};

export type Expense = {
  id: string;
  group_id: string;
  month: string;
  description: string;
  amount_cents: number;
  created_at: string;
};

export type Match = {
  id: string;
  group_id: string;
  starts_at: string;
  opponent: string;
  location: string;
  contact_name: string;
  contact_phone: string;
  notes: string;
  our_score: number | null;
  their_score: number | null;
  created_at: string;
};
