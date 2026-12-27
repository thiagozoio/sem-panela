/* eslint-disable @next/next/no-img-element -- fotos e escudos vêm do Storage, em tamanho pequeno */
import type { CSSProperties } from "react";
import { formatRating, initials, type CardStats } from "@/lib/player-card";
import type { Outcome } from "@/lib/standings";

export type PlayerCardProps = {
  groupName: string;
  crestUrl: string | null;
  accent: string;
  name: string;
  number: number | null;
  photoUrl: string | null;
  position: string | null;
  team: string | null;
  since: string;
  periodTitle: string;
  stats: CardStats;
};

const sinceLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { month: "short", year: "numeric", timeZone: "America/Sao_Paulo" }).replace(" de ", "/").replace(".", "");

/** Escudo da pelada: o que o organizador mandou ou um escudo com as iniciais, na cor do grupo. */
export function Crest({ url, name, accent, className = "" }: { url: string | null; name: string; accent: string; className?: string }) {
  if (url) return <img src={url} alt={`Escudo ${name}`} className={`object-contain ${className}`} />;
  const text = initials(name);
  return (
    <svg viewBox="0 0 200 230" className={className} role="img" aria-label={`Escudo ${name}`}>
      <path d="M100 6 L188 30 V110 C188 165 150 200 100 224 C50 200 12 165 12 110 V30 Z" fill={accent} />
      <path d="M100 20 L174 40 V110 C174 157 142 188 100 208 C58 188 26 157 26 110 V40 Z" fill="#0b0b0d" />
      <text x="100" y={text.length > 2 ? 128 : 134} textAnchor="middle" fill={accent} fontWeight={900} fontSize={text.length > 2 ? 58 : 72} fontFamily="Inter, system-ui, sans-serif">
        {text}
      </text>
    </svg>
  );
}

/** Foto do jogador; sem foto, as iniciais do nome. */
export function PlayerPhoto({ url, name, className = "" }: { url: string | null; name: string; className?: string }) {
  if (url) return <img src={url} alt={name} className={`object-cover ${className}`} />;
  return (
    <div className={`grid place-items-center bg-[#1b1b1f] font-black text-white/70 ${className}`}>
      <span className="text-[2.2em]">{initials(name, 2)}</span>
    </div>
  );
}

function FormBadge({ o }: { o: Outcome }) {
  const cls = o === "V" ? "bg-[var(--a)] text-[#0b0b0d]" : o === "E" ? "bg-[#55555c] text-white" : "bg-[#2a2a2e] text-[#9b9ba3] ring-1 ring-[#3a3a40]";
  return <span className={`grid h-6 w-6 place-items-center rounded-md text-[11px] font-extrabold ${cls}`}>{o}</span>;
}

/** Card do jogador no visual escuro, com a cor de destaque da pelada. */
export function PlayerCard(p: PlayerCardProps) {
  const s = p.stats;
  const tiles: { value: string; label: string; hl?: boolean }[] = [
    { value: String(s.played), label: "Jogos" },
    { value: `${s.winPct}%`, label: "Vitórias" },
    { value: String(s.goals), label: "Gols", hl: true },
    { value: `${s.mvp}×`, label: "Craque", hl: true },
    { value: formatRating(s.rating), label: "Nota" },
    { value: String(s.titles), label: "Títulos" },
  ];
  const subtitle = [p.position, p.team].filter(Boolean).join(" · ");
  return (
    <div
      style={{ "--a": p.accent } as CSSProperties}
      className="relative overflow-hidden rounded-3xl bg-[#0b0b0d] p-4 text-white shadow-lg ring-1 ring-[#232327]"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full opacity-25 blur-2xl"
        style={{ background: p.accent }}
      />
      {p.number != null && (
        <div
          aria-hidden
          className="pointer-events-none absolute -right-2 top-12 select-none text-[150px] font-black leading-none tracking-tighter text-transparent"
          style={{ WebkitTextStroke: `1.5px color-mix(in srgb, ${p.accent} 25%, transparent)` }}
        >
          {p.number}
        </div>
      )}

      <div className="relative flex items-center gap-2.5 border-b border-[#232327] pb-3">
        <Crest url={p.crestUrl} name={p.groupName} accent={p.accent} className="h-9 w-8 shrink-0" />
        <span className="truncate text-sm font-black uppercase tracking-wide">{p.groupName}</span>
        <span className="ml-auto shrink-0 text-[10px] font-semibold uppercase tracking-[0.25em] text-[var(--a)]">{p.periodTitle}</span>
      </div>

      <div className="relative mt-4 flex items-center gap-4">
        <div className="relative shrink-0">
          <PlayerPhoto url={p.photoUrl} name={p.name} className="h-24 w-24 rounded-full border-[3px] border-[var(--a)] text-[14px]" />
          <Crest url={p.crestUrl} name={p.groupName} accent={p.accent} className="absolute -bottom-1 -right-2 h-9 w-8 drop-shadow" />
        </div>
        <div className="min-w-0">
          {subtitle && <p className="truncate text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9b9ba3]">{subtitle}</p>}
          <p className="mt-1 break-words text-[26px] font-black uppercase leading-none tracking-tight">
            {p.name} {p.number != null && <span className="text-[var(--a)]">{p.number}</span>}
          </p>
          <p className="mt-1.5 text-xs text-[#c9c9cf]">No grupo desde {sinceLabel(p.since)}</p>
        </div>
      </div>

      <div className="relative mt-4 grid grid-cols-3 gap-2">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl bg-[#1b1b1f] px-1 py-2.5 text-center">
            <b className={`block text-2xl font-black ${t.hl ? "text-[var(--a)]" : ""}`}>{t.value}</b>
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.15em] text-[#9b9ba3]">{t.label}</span>
          </div>
        ))}
      </div>

      {s.form.length > 0 && (
        <div className="relative mt-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#9b9ba3]">
          Últimos
          {s.form.map((o, i) => (
            <FormBadge key={i} o={o} />
          ))}
        </div>
      )}
    </div>
  );
}
