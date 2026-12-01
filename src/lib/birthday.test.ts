import { describe, expect, it } from "vitest";
import { birthdayInYear, birthdaysThisWeek, birthdayWhen, daysToBirthday, joinNames, parseBirthday } from "./birthday";
import type { Member } from "./types";

const member = (name: string, day: number | null, month: number | null, extra: Partial<Member> = {}): Member => ({
  id: name,
  group_id: "g",
  user_id: null,
  name,
  position: "linha",
  skill: 3,
  phone: "",
  kind: "avulso",
  is_organizer: false,
  active: true,
  birth_day: day,
  birth_month: month,
  created_at: "",
  ...extra,
});

describe("parseBirthday", () => {
  it("aceita datas válidas", () => {
    expect(parseBirthday("12", "3")).toEqual({ day: 12, month: 3 });
    expect(parseBirthday("29", "2")).toEqual({ day: 29, month: 2 });
  });
  it("recusa vazio e datas que não existem", () => {
    expect(parseBirthday("", "")).toBeNull();
    expect(parseBirthday("12", "")).toBeNull();
    expect(parseBirthday("31", "4")).toBeNull();
    expect(parseBirthday("30", "2")).toBeNull();
    expect(parseBirthday("0", "1")).toBeNull();
  });
});

describe("daysToBirthday", () => {
  it("conta para frente e para trás perto do dia", () => {
    expect(daysToBirthday({ day: 30, month: 11 }, "2026-11-30")).toBe(0);
    expect(daysToBirthday({ day: 2, month: 12 }, "2026-11-30")).toBe(2);
    expect(daysToBirthday({ day: 28, month: 11 }, "2026-11-30")).toBe(-2);
    expect(daysToBirthday({ day: 27, month: 11 }, "2026-11-30")).toBe(362);
  });
  it("vira o ano", () => {
    expect(daysToBirthday({ day: 2, month: 1 }, "2026-12-30")).toBe(3);
    expect(daysToBirthday({ day: 30, month: 12 }, "2027-01-01")).toBe(-2);
  });
  it("29 de fevereiro comemora no dia 28 fora do ano bissexto", () => {
    expect(birthdayInYear({ day: 29, month: 2 }, 2027)).toBe("2027-02-28");
    expect(birthdayInYear({ day: 29, month: 2 }, 2028)).toBe("2028-02-29");
    expect(daysToBirthday({ day: 29, month: 2 }, "2027-02-28")).toBe(0);
  });
});

describe("birthdaysThisWeek", () => {
  it("mostra só a semana do aniversário, hoje primeiro, sem convidados nem quem saiu", () => {
    const list = birthdaysThisWeek(
      [
        member("Ana", 3, 12),
        member("Beto", 30, 11),
        member("Caio", 29, 11),
        member("Duda", 20, 12),
        member("Edu", 30, 11, { guest: true }),
        member("Fabi", 30, 11, { active: false }),
        member("Gil", null, null),
      ],
      "2026-11-30",
    );
    expect(list.map((e) => [e.member.name, e.days, e.date])).toEqual([
      ["Beto", 0, "2026-11-30"],
      ["Caio", -1, "2026-11-29"],
      ["Ana", 3, "2026-12-03"],
    ]);
  });
});

describe("textos", () => {
  it("birthdayWhen", () => {
    expect(birthdayWhen(0, "2026-11-30")).toBe("Hoje");
    expect(birthdayWhen(1, "2026-12-01")).toBe("Amanhã");
    expect(birthdayWhen(-1, "2026-11-29")).toBe("Ontem");
    expect(birthdayWhen(3, "2026-12-03")).toBe("Quinta, 3/12");
    expect(birthdayWhen(-2, "2026-11-28")).toBe("Foi sábado, 28/11");
  });
  it("joinNames", () => {
    expect(joinNames(["Ana"])).toBe("Ana");
    expect(joinNames(["Ana", "Beto", "Caio"])).toBe("Ana, Beto e Caio");
  });
});
