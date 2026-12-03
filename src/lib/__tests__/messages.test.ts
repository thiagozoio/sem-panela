import { describe, expect, it } from "vitest";
import { canceledMessage, listMessage, teamNames, fixedTeamsMessage } from "../messages";
import type { ListEntry } from "../attendance";
import type { Member } from "../types";

const entry = (id: string, name: string, position = "linha"): ListEntry => ({
  member: { id, name, position } as Member,
  confirmedAt: "2026-11-01T10:00:00Z",
  priority: false,
});

describe("listMessage", () => {
  const confirmed = [entry("a", "Ana", "goleiro"), entry("b", "Beto"), entry("c", "Caio")];

  it("sem times, lista só os nomes", () => {
    const msg = listMessage("Pelada", "2026-11-05T22:00:00Z", confirmed, [], [], 10, "https://x/g/1", "society");
    expect(msg).toContain("1. Ana 🧤\n");
    expect(msg).not.toContain("·");
  });

  it("com times, separa os confirmados por time e deixa quem não tem time no fim", () => {
    const teamOf = teamNames([
      { name: "Azul", member_ids: ["b", "x"] },
      { name: "Amarelo", member_ids: ["a"] },
      { name: "Branco", member_ids: ["y"] },
    ]);
    const msg = listMessage("Pelada", "2026-11-05T22:00:00Z", confirmed, [], [], 10, "https://x/g/1", "society", teamOf);
    expect(msg).toContain("*Confirmados (3/10)*\n\n*Azul (1)*\n1. Beto\n\n*Amarelo (1)*\n1. Ana 🧤\n\n*Sem time (1)*\n1. Caio\n");
    expect(msg).not.toContain("Branco");
  });

  it("em cada time, o goleiro é o 1", () => {
    const list = [entry("b", "Beto"), entry("c", "Caio"), entry("a", "Ana", "goleiro")];
    const teamOf = teamNames([{ name: "Azul", member_ids: ["a", "b", "c"] }]);
    const msg = listMessage("Pelada", "2026-11-05T22:00:00Z", list, [], [], 10, "https://x/g/1", "society", teamOf);
    expect(msg).toContain("*Azul (3)*\n1. Ana 🧤\n2. Beto\n3. Caio\n");
  });

  it("mostra quem avisou que não vai", () => {
    const msg = listMessage("Pelada", "2026-11-05T22:00:00Z", confirmed, [], [{ name: "Davi" }, { name: "Edu" }], 10, "https://x/g/1", "society");
    expect(msg).toContain("*Não vão (2)*\n❌ Davi\n❌ Edu");
  });
  it("sem ninguém fora, não mostra a seção", () => {
    const msg = listMessage("Pelada", "2026-11-05T22:00:00Z", confirmed, [], [], 10, "https://x/g/1", "society");
    expect(msg).not.toContain("Não vão");
  });

  it("marca o convidado na lista", () => {
    const guest = { ...entry("g", "Pedro"), member: { ...entry("g", "Pedro").member, guest: true } };
    const msg = listMessage("Pelada", "2026-11-05T22:00:00Z", [...confirmed, guest], [], [], 10, "https://x/g/1", "society");
    expect(msg).toContain("4. Pedro (convidado)");
    expect(msg).not.toContain("Ana (convidado)");
  });
});

describe("canceledMessage", () => {
  it("avisa o cancelamento com motivo e link", () => {
    const text = canceledMessage("Pelada", "2026-11-26T22:00:00Z", " chuva ", "https://coletinho.com.br/g/1");
    expect(text).toContain("jogo cancelado");
    expect(text).toContain("Motivo: chuva");
    expect(text).toContain("https://coletinho.com.br/g/1");
  });

  it("sem motivo não escreve a linha do motivo", () => {
    expect(canceledMessage("Pelada", "2026-11-26T22:00:00Z", "", "x")).not.toContain("Motivo");
  });
});

describe("fixedTeamsMessage", () => {
  it("lista todos os jogadores de cada time do mês", () => {
    const text = fixedTeamsMessage("Pelada", "dezembro de 2026", [
      { name: "Azul", players: [{ member_id: "1", name: "Ana", position: "linha" }, { member_id: "2", name: "Beto", position: "goleiro" }] },
      { name: "Amarelo", players: [{ member_id: "3", name: "Caio", position: "linha" }] },
    ], "society");
    expect(text).toContain("*Pelada*: times do mês");
    expect(text).toContain("dezembro de 2026");
    expect(text).toContain("*Azul*");
    expect(text).toContain("🧤 Beto");
    expect(text).toContain("Caio");
  });
});
