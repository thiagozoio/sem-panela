import { describe, expect, it } from "vitest";
import { deviceLabel, devicesByPerson, parseUserAgent, summarizeDevices, type DeviceRow } from "../device";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  iphoneInstagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidSamsung:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  windowsEdge:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  macFirefox: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:133.0) Gecko/20100101 Firefox/133.0",
};

describe("parseUserAgent", () => {
  it("reconhece sistema e navegador", () => {
    expect(parseUserAgent(UA.iphoneSafari)).toEqual({ os: "iPhone", browser: "Safari" });
    expect(parseUserAgent(UA.iphoneChrome)).toEqual({ os: "iPhone", browser: "Chrome" });
    expect(parseUserAgent(UA.iphoneInstagram)).toEqual({ os: "iPhone", browser: "Instagram" });
    expect(parseUserAgent(UA.androidChrome)).toEqual({ os: "Android", browser: "Chrome" });
    expect(parseUserAgent(UA.androidSamsung)).toEqual({ os: "Android", browser: "Samsung Internet" });
    expect(parseUserAgent(UA.windowsEdge)).toEqual({ os: "Windows", browser: "Edge" });
    expect(parseUserAgent(UA.macSafari)).toEqual({ os: "Mac", browser: "Safari" });
    expect(parseUserAgent(UA.macFirefox)).toEqual({ os: "Mac", browser: "Firefox" });
    expect(parseUserAgent("")).toEqual({ os: "Outro", browser: "Outro" });
  });

  it("iPad que se apresenta como Mac", () => {
    expect(parseUserAgent(UA.macSafari, true).os).toBe("iPad");
  });
});

const row = (user_id: string, os: string, browser: string, mode: DeviceRow["mode"], last: string): DeviceRow => ({
  user_id, name: user_id, groups: "Pelada", os, browser, mode, first_seen_at: last, last_seen_at: last, from_admin: false,
});

describe("resumo", () => {
  const rows = [
    row("ana", "iPhone", "Safari", "instalado", "2026-11-29T10:00:00Z"),
    row("ana", "iPhone", "Safari", "site", "2026-11-20T10:00:00Z"),
    row("bia", "Android", "Chrome", "app_android", "2026-11-30T10:00:00Z"),
    row("caio", "iPhone", "Chrome", "site", "2026-11-28T10:00:00Z"),
  ];

  it("conta pessoas, não registros", () => {
    const s = summarizeDevices(rows);
    expect(s.people).toBe(3);
    expect(s.os).toEqual([{ label: "iPhone", users: 2 }, { label: "Android", users: 1 }]);
    expect(s.browser).toEqual([{ label: "Chrome", users: 2 }, { label: "Safari", users: 1 }]);
    expect(s.mode[0]).toEqual({ label: "Site no navegador", users: 2 });
  });

  it("agrupa por pessoa, mais recente primeiro", () => {
    const p = devicesByPerson(rows);
    expect(p.map((x) => x.user_id)).toEqual(["bia", "ana", "caio"]);
    expect(p[1].devices.map((d) => d.mode)).toEqual(["instalado", "site"]);
    expect(deviceLabel(p[0].devices[0])).toBe("Android · Chrome · app Google Play");
  });
});
