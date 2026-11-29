import { describe, expect, it } from "vitest";
import { nameKey, sameNameTaken } from "../names";

describe("nameKey", () => {
  it("ignora maiúsculas, acentos e espaços", () => {
    expect(nameKey("  Conta  de TÉSTE ")).toBe(nameKey("conta de teste"));
    expect(nameKey("João")).toBe("joao");
  });
});

describe("sameNameTaken", () => {
  const members = [
    { id: "1", name: "Conta de teste", active: true, guest: false },
    { id: "2", name: "Zé", active: false, guest: false },
    { id: "3", name: "Vini", active: true, guest: true },
  ];
  it("acha jogador ativo com o mesmo nome", () => {
    expect(sameNameTaken("Conta de Teste", members)).toBe(true);
  });
  it("não conta o próprio jogador, quem saiu do grupo nem convidado", () => {
    expect(sameNameTaken("conta de teste", members, "1")).toBe(false);
    expect(sameNameTaken("ze", members)).toBe(false);
    expect(sameNameTaken("vini", members)).toBe(false);
  });
});
