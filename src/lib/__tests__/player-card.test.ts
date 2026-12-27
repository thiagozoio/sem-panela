import { describe, expect, it } from "vitest";
import { accentOf, cardStats, craquesByGame, formatRating, inPeriod, initials, parseShirtNumber, periodOf, periodTitle, type VoteResult } from "../player-card";
import type { ResultGame } from "../standings";

const team = (name: string, ids: string[]) => ({ name, players: ids.map((id) => ({ member_id: id, name: id, position: "linha" as const })) });

const game = (id: string, startsAt: string, scores: number[], goals: [string, number][] = []): ResultGame => ({
  id,
  starts_at: startsAt,
  canceled_at: null,
  teams: [team("Amarelo", ["rafa", "beto"]), team("Azul", ["caio", "duda"])],
  scores,
  game_goals: goals.map(([member_id, g]) => ({ member_id, goals: g })),
});

const vote = (game_id: string, starts_at: string, member_id: string, mvp_votes: number, rating_avg: number | null = null, rating_votes = 0): VoteResult => ({
  game_id,
  starts_at,
  member_id,
  mvp_votes,
  rating_avg,
  rating_votes,
});

describe("período do card", () => {
  it("lê o período da URL, com o ano como padrão", () => {
    expect(periodOf("mes")).toBe("mes");
    expect(periodOf("tudo")).toBe("tudo");
    expect(periodOf(undefined)).toBe("ano");
    expect(periodOf("x")).toBe("ano");
  });
  it("filtra pelo ano ou pelo mês de hoje", () => {
    expect(inPeriod("2026-03-10", "ano", "2026-12-27")).toBe(true);
    expect(inPeriod("2025-12-30", "ano", "2026-12-27")).toBe(false);
    expect(inPeriod("2026-11-30", "mes", "2026-12-27")).toBe(false);
    expect(inPeriod("2020-01-01", "tudo", "2026-12-27")).toBe(true);
  });
  it("dá o título do período", () => {
    expect(periodTitle("ano", "2026-12-27")).toBe("Temporada 2026");
    expect(periodTitle("mes", "2026-12-27")).toBe("Dezembro 2026");
    expect(periodTitle("tudo", "2026-12-27")).toBe("Desde sempre");
  });
});

describe("craque de cada jogo", () => {
  it("é o mais votado, com empate para todos", () => {
    const c = craquesByGame([vote("g1", "2026-12-01T22:00:00Z", "rafa", 3), vote("g1", "2026-12-01T22:00:00Z", "caio", 3), vote("g1", "2026-12-01T22:00:00Z", "beto", 1)]);
    expect(c.get("g1")?.ids.sort()).toEqual(["caio", "rafa"]);
  });
  it("sem votos, vale a maior nota com 2 notas ou mais", () => {
    const c = craquesByGame([vote("g1", "2026-12-01T22:00:00Z", "rafa", 0, 9, 1), vote("g1", "2026-12-01T22:00:00Z", "beto", 0, 8, 3)]);
    expect(c.get("g1")?.ids).toEqual(["beto"]);
  });
});

describe("números do card", () => {
  const games = [
    game("g1", "2026-12-03T22:00:00Z", [5, 3], [["rafa", 2], ["caio", 1]]),
    game("g2", "2026-12-10T22:00:00Z", [2, 2], [["rafa", 1]]),
    game("g3", "2026-11-05T22:00:00Z", [0, 1], [["caio", 1]]),
    game("g0", "2025-06-05T22:00:00Z", [3, 0], [["rafa", 4]]),
  ].sort((a, b) => a.starts_at.localeCompare(b.starts_at)); // como vem do banco
  const votes = [
    vote("g1", "2026-12-03T22:00:00Z", "rafa", 5, 8.5, 4),
    vote("g1", "2026-12-03T22:00:00Z", "caio", 2, 7, 4),
    vote("g2", "2026-12-10T22:00:00Z", "rafa", 1, 7, 3),
    vote("g2", "2026-12-10T22:00:00Z", "beto", 4, 8, 3),
    vote("g0", "2025-06-05T22:00:00Z", "rafa", 6, 9, 3),
  ];
  const base = { memberId: "rafa", games, votes, championships: [], today: "2026-12-27" };

  it("soma jogos, vitórias, gols, craque e nota no ano", () => {
    const s = cardStats({ ...base, period: "ano" });
    expect(s).toMatchObject({ played: 3, wins: 1, draws: 1, losses: 1, winPct: 33, goals: 3, mvp: 1, rating: 7.8 });
    expect(s.form).toEqual(["D", "V", "E"]);
  });
  it("só o mês", () => {
    expect(cardStats({ ...base, period: "mes" })).toMatchObject({ played: 2, goals: 3, mvp: 1 });
  });
  it("desde sempre, com o título do mês que já acabou", () => {
    const s = cardStats({ ...base, period: "tudo" });
    expect(s).toMatchObject({ played: 4, goals: 7, mvp: 2 });
    // Campeão de junho/2025 (único jogo do mês, venceu) e de dezembro ainda não (mês aberto).
    expect(s.titles).toBe(1);
  });
  it("jogador sem jogos fica zerado", () => {
    expect(cardStats({ ...base, memberId: "novo", period: "ano" })).toMatchObject({ played: 0, winPct: 0, goals: 0, mvp: 0, rating: null, titles: 0, form: [] });
  });
});

describe("ajudas do card", () => {
  it("iniciais do escudo", () => {
    expect(initials("Amigos da Bola FC")).toBe("ABF");
    expect(initials("Pelada")).toBe("P");
    expect(initials("Rachão de Sábado")).toBe("RS");
  });
  it("cor de destaque válida ou amarelo", () => {
    expect(accentOf("#3B82F6")).toBe("#3b82f6");
    expect(accentOf("red")).toBe("#facc15");
    expect(accentOf(null)).toBe("#facc15");
  });
  it("número da camisa de 0 a 99", () => {
    expect(parseShirtNumber("10")).toBe(10);
    expect(parseShirtNumber("0")).toBe(0);
    expect(parseShirtNumber("100")).toBeNull();
    expect(parseShirtNumber("")).toBeNull();
    expect(parseShirtNumber("ab")).toBeNull();
  });
  it("nota com vírgula", () => {
    expect(formatRating(7.75)).toBe("7,8");
    expect(formatRating(null)).toBe("–");
  });
});
