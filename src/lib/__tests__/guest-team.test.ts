import { describe, expect, it } from "vitest";
import { addToTeam, moveToTeam, removeFromTeams } from "../guest-team";
import type { Team } from "../types";

const p = (id: string) => ({ member_id: id, name: id, position: "linha" as const });
const teams: Team[] = [
  { name: "Azul", players: [p("a"), p("b"), p("c")] },
  { name: "Branco", players: [p("d"), p("e")] },
];

describe("addToTeam", () => {
  it("põe no time escolhido", () => {
    const out = addToTeam(teams, p("g"), "Azul");
    expect(out[0].players.map((x) => x.member_id)).toEqual(["a", "b", "c", "g"]);
    expect(out[1].players).toHaveLength(2);
  });
  it("sem escolha, completa o time com menos gente", () => {
    const out = addToTeam(teams, p("g"), "");
    expect(out[1].players.map((x) => x.member_id)).toContain("g");
  });
  it("trocar de time não duplica", () => {
    const once = addToTeam(teams, p("g"), "Azul");
    const twice = addToTeam(once, p("g"), "Branco");
    expect(twice.flatMap((t) => t.players).filter((x) => x.member_id === "g")).toHaveLength(1);
    expect(twice[1].players.map((x) => x.member_id)).toContain("g");
  });
  it("removeFromTeams tira de todos", () => {
    expect(removeFromTeams(addToTeam(teams, p("g"), "Azul"), "g").flatMap((t) => t.players)).toHaveLength(5);
  });
});

describe("moveToTeam", () => {
  it("leva o jogador para o outro time", () => {
    const out = moveToTeam(teams, "a", 1);
    expect(out[0].players.map((x) => x.member_id)).toEqual(["b", "c"]);
    expect(out[1].players.map((x) => x.member_id)).toEqual(["d", "e", "a"]);
  });
  it("mesmo time: continua lá, sem duplicar", () => {
    const out = moveToTeam(teams, "a", 0);
    expect(out[0].players.filter((x) => x.member_id === "a")).toHaveLength(1);
  });
  it("time inválido ou jogador fora dos times: não muda nada", () => {
    expect(moveToTeam(teams, "a", 5)).toBe(teams);
    expect(moveToTeam(teams, "zz", 1)).toBe(teams);
  });
});
