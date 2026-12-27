/* eslint-disable @next/next/no-img-element -- ImageResponse (Satori) só entende <img> */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { formatRating, initials, periodOf } from "@/lib/player-card";
import type { Outcome } from "@/lib/standings";
import { APP_NAME, SITE_HOST } from "@/lib/brand";
import { SUPABASE_URL } from "@/lib/supabase/env";
import { loadCard, type CardData } from "../../data";

// Imagem do card para compartilhar (1080 x 1350, formato de post do Instagram), no mesmo
// visual escuro da tela, com a cor e o escudo da pelada.

const root = process.cwd();
const fonts = Promise.all([
  readFile(join(root, "src/assets/fonts/Inter-SemiBold.otf")),
  readFile(join(root, "src/assets/fonts/Inter-Black.otf")),
  readFile(join(root, "public/coletinho-simbolo-128.png")),
]);

const BG = "#0b0b0d";
const MUTED = "#9b9ba3";
const TILE = "#1b1b1f";

/** "#facc15" + 0.3 -> "rgba(250,204,21,0.3)" (o Satori não entende color-mix). */
function alpha(hex: string, a: number) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/**
 * Foto e escudo já baixados, como data URL. Só baixa do Storage do próprio Supabase
 * (as URLs são gravadas pelo servidor); se falhar, o card sai sem a imagem.
 */
async function inline(url: string | null): Promise<string | null> {
  if (!url || !url.startsWith(`${SUPABASE_URL}/storage/v1/object/public/`)) return null;
  try {
    const res = await fetch(url, { cache: "force-cache" });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(png|jpeg)/.test(type)) return null;
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

const sinceLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { month: "short", year: "numeric", timeZone: "America/Sao_Paulo" }).replace(" de ", "/").replace(".", "");

function Crest({ card, size }: { card: CardData; size: number }) {
  const h = Math.round(size * 1.15);
  if (card.crestUrl) return <img src={card.crestUrl} width={size} height={h} style={{ objectFit: "contain" }} alt="" />;
  const text = initials(card.groupName);
  return (
    <div style={{ display: "flex", position: "relative", width: size, height: h, alignItems: "center", justifyContent: "center" }}>
      <svg viewBox="0 0 200 230" width={size} height={h} style={{ position: "absolute", top: 0, left: 0 }}>
        <path d="M100 6 L188 30 V110 C188 165 150 200 100 224 C50 200 12 165 12 110 V30 Z" fill={card.accent} />
        <path d="M100 20 L174 40 V110 C174 157 142 188 100 208 C58 188 26 157 26 110 V40 Z" fill={BG} />
      </svg>
      <span style={{ color: card.accent, fontWeight: 900, fontSize: size * (text.length > 2 ? 0.28 : 0.36), marginTop: -size * 0.08 }}>{text}</span>
    </div>
  );
}

function form(o: Outcome, accent: string) {
  const style =
    o === "V" ? { background: accent, color: BG } : o === "E" ? { background: "#55555c", color: "#fff" } : { background: "#2a2a2e", color: MUTED, border: "2px solid #3a3a40" };
  return (
    <div style={{ display: "flex", width: 46, height: 46, borderRadius: 10, alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 900, ...style }}>{o}</div>
  );
}

export async function GET(req: Request, ctx: RouteContext<"/g/[id]/card/[memberId]/imagem">) {
  const { id, memberId } = await ctx.params;
  const period = periodOf(new URL(req.url).searchParams.get("p"));
  const [{ card: loaded }, [semi, black, symbol]] = await Promise.all([loadCard(id, memberId, period), fonts]);
  const [photoUrl, crestUrl] = await Promise.all([inline(loaded.photoUrl), inline(loaded.crestUrl)]);
  const card = { ...loaded, photoUrl, crestUrl };
  const s = card.stats;
  const a = card.accent;
  const symbolSrc = `data:image/png;base64,${symbol.toString("base64")}`;
  const subtitle = [card.position, card.team].filter(Boolean).join(" · ").toUpperCase();
  const name = card.name.toUpperCase();
  // Nome e número numa linha só, quando cabe: a letra diminui para nomes compridos.
  const len = name.length + (card.number != null ? 3 : 0);
  const nameSize = len <= 7 ? 108 : len <= 10 ? 84 : len <= 14 ? 66 : 54;
  const tiles: { value: string; label: string; hl?: boolean }[] = [
    { value: String(s.played), label: "JOGOS" },
    { value: `${s.winPct}%`, label: "VITÓRIAS" },
    { value: String(s.goals), label: "GOLS", hl: true },
    { value: `${s.mvp}×`, label: "CRAQUE", hl: true },
    { value: formatRating(s.rating), label: "NOTA" },
    { value: String(s.titles), label: "TÍTULOS" },
  ];

  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: BG, color: "#fff", fontFamily: "Inter", position: "relative", padding: "56px 64px 44px" }}>
        <div style={{ display: "flex", position: "absolute", left: 90, top: 120, width: 900, height: 900, borderRadius: 450, backgroundImage: `radial-gradient(circle, ${alpha(a, 0.22)} 0%, ${alpha(a, 0)} 62%)` }} />
        {card.number != null && (
          <div style={{ display: "flex", position: "absolute", right: -30, top: 250, fontSize: 560, fontWeight: 900, lineHeight: 1, color: alpha(a, 0.07), letterSpacing: -20 }}>
            {String(card.number)}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 22, paddingBottom: 36, borderBottom: "2px solid #232327" }}>
          <Crest card={card} size={92} />
          <div style={{ display: "flex", fontSize: 40, fontWeight: 900, maxWidth: 560, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{card.groupName.toUpperCase()}</div>
        </div>

        <div style={{ display: "flex", marginTop: 40, color: a, fontSize: 26, letterSpacing: 9, fontWeight: 600 }}>{`${card.periodTitle.toUpperCase()} · CARD DO JOGADOR`}</div>

        <div style={{ display: "flex", marginTop: 40, alignItems: "center", gap: 48 }}>
          <div style={{ display: "flex", position: "relative", width: 420, height: 420 }}>
            {card.photoUrl ? (
              <img src={card.photoUrl} width={420} height={420} alt="" style={{ borderRadius: 210, border: `8px solid ${a}`, objectFit: "cover" }} />
            ) : (
              <div style={{ display: "flex", width: 420, height: 420, borderRadius: 210, border: `8px solid ${a}`, background: TILE, alignItems: "center", justifyContent: "center", fontSize: 150, fontWeight: 900, color: "rgba(255,255,255,0.7)" }}>
                {initials(card.name, 2)}
              </div>
            )}
            <div style={{ display: "flex", position: "absolute", right: -10, bottom: -20 }}>
              <Crest card={card} size={120} />
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            {subtitle && <div style={{ display: "flex", color: MUTED, fontSize: 26, letterSpacing: 8, fontWeight: 600 }}>{subtitle}</div>}
            <div style={{ display: "flex", flexWrap: "wrap", marginTop: 14, fontSize: nameSize, fontWeight: 900, lineHeight: 1, letterSpacing: -1 }}>
              <span>{name}</span>
              {card.number != null && <span style={{ color: a, marginLeft: 24 }}>{String(card.number)}</span>}
            </div>
            <div style={{ display: "flex", marginTop: 22, fontSize: 28, color: "#c9c9cf" }}>{`No grupo desde ${sinceLabel(card.since)}`}</div>
            {s.form.length > 0 && (
              <div style={{ display: "flex", marginTop: 30, gap: 10, alignItems: "center", color: MUTED, fontSize: 22, letterSpacing: 4, fontWeight: 600 }}>
                <span style={{ marginRight: 6 }}>ÚLTIMOS</span>
                {s.form.map((o) => form(o, a))}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", background: "#141417", border: "2px solid #232327", borderRadius: 36, padding: "30px 36px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {tiles.map((t) => (
              <div key={t.label} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 280, background: TILE, borderRadius: 24, padding: "22px 10px" }}>
                <div style={{ display: "flex", fontSize: 66, fontWeight: 900, lineHeight: 1, color: t.hl ? a : "#fff" }}>{t.value}</div>
                <div style={{ display: "flex", marginTop: 10, fontSize: 21, fontWeight: 600, color: MUTED, letterSpacing: 4 }}>{t.label}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", marginTop: 30, justifyContent: "space-between", alignItems: "center", color: "#7d7d85", fontSize: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, color: "#fff", fontWeight: 900, fontSize: 28 }}>
            <img src={symbolSrc} width={48} height={48} alt="" />
            {APP_NAME}
          </div>
          <span>{SITE_HOST}</span>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1350,
      fonts: [
        { name: "Inter", data: semi, weight: 600, style: "normal" },
        { name: "Inter", data: black, weight: 900, style: "normal" },
      ],
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
