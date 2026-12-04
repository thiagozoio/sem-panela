import { describe, expect, it } from "vitest";
import { progressLabel, reminderStage } from "../votes";

const start = "2026-12-02T23:00:00.000Z"; // quarta, 20h de Brasília
const at = (hours: number) => new Date(new Date(start).getTime() + hours * 3600_000);

describe("reminderStage", () => {
  it("nada antes de 2 horas do início", () => {
    expect(reminderStage({ starts_at: start }, at(1.5))).toBeNull();
  });
  it("pós-jogo depois de 2 horas, uma vez só", () => {
    expect(reminderStage({ starts_at: start }, at(2))).toBe("pos-jogo");
    expect(reminderStage({ starts_at: start }, at(23))).toBe("pos-jogo");
    expect(reminderStage({ starts_at: start, vote_reminded_at: at(2).toISOString() }, at(3))).toBeNull();
  });
  it("última chamada no último dia, até 1 hora antes de fechar", () => {
    expect(reminderStage({ starts_at: start, vote_reminded_at: "x" }, at(24))).toBe("ultima-chamada");
    expect(reminderStage({ starts_at: start }, at(30))).toBe("ultima-chamada");
    expect(reminderStage({ starts_at: start, vote_last_call_at: "x" }, at(30))).toBeNull();
    expect(reminderStage({ starts_at: start }, at(47.5))).toBeNull();
    expect(reminderStage({ starts_at: start }, at(49))).toBeNull();
  });
});

describe("progressLabel", () => {
  it("mostra quantos já votaram", () => {
    expect(progressLabel(8, 14, true, "votaram")).toBe("8 de 14 já votaram.");
    expect(progressLabel(0, 14, true, "votaram")).toBe("Ninguém votou ainda. 14 podem votar.");
    expect(progressLabel(14, 14, true, "votaram")).toBe("Todo mundo já votou! 🎉");
    expect(progressLabel(5, 14, true, "deram notas")).toBe("5 de 14 já deram notas.");
    expect(progressLabel(12, 14, false, "votaram")).toBe("12 de 14 votaram.");
  });
});
