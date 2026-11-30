import { describe, expect, it } from "vitest";
import { announcementStatus, endsAt, linkify, parseAudience } from "../announcements";

describe("recados", () => {
  const now = new Date("2026-12-01T12:00:00Z");

  it("público padrão é todos", () => {
    expect(parseAudience("organizadores")).toBe("organizadores");
    expect(parseAudience("x")).toBe("todos");
    expect(parseAudience(null)).toBe("todos");
  });

  it("data de fim só para as durações da lista", () => {
    expect(endsAt(7, now)).toBe("2026-12-08T12:00:00.000Z");
    expect(endsAt(0, now)).toBeNull();
    expect(endsAt(5, now)).toBeNull();
  });

  it("situação do recado", () => {
    expect(announcementStatus({ ends_at: null, archived_at: null }, now)).toBe("no_ar");
    expect(announcementStatus({ ends_at: "2026-12-02T00:00:00Z", archived_at: null }, now)).toBe("no_ar");
    expect(announcementStatus({ ends_at: "2026-11-30T00:00:00Z", archived_at: null }, now)).toBe("encerrado");
    expect(announcementStatus({ ends_at: null, archived_at: "2026-11-30T00:00:00Z" }, now)).toBe("tirado");
  });

  it("transforma links em clicáveis sem pegar a pontuação", () => {
    expect(linkify("Veja https://coletinho.com.br/como-usar.")).toEqual([
      { text: "Veja " },
      { text: "https://coletinho.com.br/como-usar", href: "https://coletinho.com.br/como-usar" },
      { text: "." },
    ]);
    expect(linkify("sem link")).toEqual([{ text: "sem link" }]);
  });
});
