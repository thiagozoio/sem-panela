"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

type TabsProps = {
  groupId: string;
  organizer: boolean;
  ranking: boolean;
  matches: boolean;
};

type Tab = { href: string; label: string; icon: ReactNode };

/*
 * Abas do grupo. A ordem é também a prioridade na barra de baixo do celular:
 * cabem 5 ícones; se houver mais abas, as 4 primeiras ficam na barra e o resto vai para "Mais".
 */
function groupTabs({ groupId, organizer, ranking, matches }: TabsProps): Tab[] {
  const base = `/g/${groupId}`;
  return [
    { href: base, label: "Jogo", icon: <BallIcon /> },
    ...(ranking ? [{ href: `${base}/classificacao`, label: "Tabela", icon: <TrophyIcon /> }] : []),
    { href: `${base}/times`, label: "Times", icon: <ShirtIcon /> },
    ...(organizer ? [{ href: `${base}/financeiro`, label: "Financeiro", icon: <WalletIcon /> }] : []),
    { href: `${base}/jogadores`, label: "Jogadores", icon: <PeopleIcon /> },
    ...(matches ? [{ href: `${base}/amistosos`, label: "Amistosos", icon: <FlagIcon /> }] : []),
    ...(organizer ? [{ href: `${base}/config`, label: "Ajustes", icon: <GearIcon /> }] : []),
  ];
}

const BAR_SLOTS = 5;

function isActive(pathname: string, href: string, base: string) {
  return pathname === href || (href !== base && pathname.startsWith(`${href}/`));
}

/** Abas no topo, só em telas largas (computador). No celular a navegação fica na barra de baixo. */
export function GroupTabs(props: TabsProps) {
  const pathname = usePathname();
  const base = `/g/${props.groupId}`;
  const tabs = groupTabs(props);
  return (
    <nav className="hidden gap-1 overflow-x-auto rounded-2xl bg-surface p-1 ring-1 ring-black/5 md:flex">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={`flex-1 whitespace-nowrap rounded-xl px-2 py-2 text-center text-[13px] font-semibold ${
            isActive(pathname, t.href, base) ? "bg-pitch-700 text-white" : "text-neutral-600 hover:bg-pitch-50"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** Barra fixa embaixo da tela no celular (como Instagram e WhatsApp). */
export function GroupBottomNav(props: TabsProps) {
  const pathname = usePathname();
  // Guarda em qual página o "Mais" foi aberto: ao trocar de página ele fecha sozinho.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const setOpen = (v: boolean) => setOpenAt(v ? pathname : null);
  const base = `/g/${props.groupId}`;
  const tabs = groupTabs(props);
  const overflow = tabs.length > BAR_SLOTS;
  const main = overflow ? tabs.slice(0, BAR_SLOTS - 1) : tabs;
  const more = overflow ? tabs.slice(BAR_SLOTS - 1) : [];
  const moreActive = more.some((t) => isActive(pathname, t.href, base));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenAt(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {/* Espaço no fim da página para a barra não cobrir o conteúdo. */}
      <div aria-hidden className="bottom-nav-spacer md:hidden" />

      {open && (
        <div className="fixed inset-0 z-40 bg-black/30 md:hidden" onClick={() => setOpen(false)} aria-hidden />
      )}

      <div className="bottom-nav fixed inset-x-0 bottom-0 z-50 md:hidden">
        {open && (
          <div
            id="menu-mais"
            className="mx-auto mb-2 w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-2xl bg-surface shadow-lg ring-1 ring-black/10"
          >
            {more.map((t) => {
              const active = isActive(pathname, t.href, base);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  onClick={() => setOpen(false)}
                  className={`flex items-center gap-3 border-b border-neutral-100 px-4 py-3.5 text-[15px] font-semibold last:border-b-0 ${
                    active ? "text-pitch-700" : "text-neutral-700"
                  }`}
                >
                  <span className="h-6 w-6">{t.icon}</span>
                  {t.label}
                </Link>
              );
            })}
          </div>
        )}

        <nav
          aria-label="Menu do grupo"
          className="border-t border-neutral-200 bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
        >
          <div className="mx-auto flex max-w-xl">
            {main.map((t) => {
              const active = isActive(pathname, t.href, base) && !open;
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] font-semibold ${
                    active ? "text-pitch-700" : "text-neutral-500"
                  }`}
                >
                  <span className={`flex h-7 w-12 items-center justify-center rounded-full ${active ? "bg-pitch-100" : ""}`}>
                    <span className="h-6 w-6">{t.icon}</span>
                  </span>
                  <span className="max-w-full truncate">{t.label}</span>
                </Link>
              );
            })}
            {overflow && (
              <button
                type="button"
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                aria-controls="menu-mais"
                className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] font-semibold ${
                  open || moreActive ? "text-pitch-700" : "text-neutral-500"
                }`}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full ${open || moreActive ? "bg-pitch-100" : ""}`}
                >
                  <span className="h-6 w-6">{open ? <CloseIcon /> : <MoreIcon />}</span>
                </span>
                <span>Mais</span>
              </button>
            )}
          </div>
        </nav>
      </div>
    </>
  );
}

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-full w-full"
      aria-hidden
    >
      {children}
    </svg>
  );
}

function BallIcon() {
  return (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 7.5 4.3 3.1-1.6 5h-5.4l-1.6-5z" />
      <path d="M12 3v4.5M20.6 9.2l-4.3 1.4M17.3 19.3l-2.6-3.7M6.7 19.3l2.6-3.7M3.4 9.2l4.3 1.4" />
    </Svg>
  );
}

function TrophyIcon() {
  return (
    <Svg>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" />
      <path d="M12 13v4M8.5 20h7M10 17h4l.5 3h-5z" />
    </Svg>
  );
}

function ShirtIcon() {
  return (
    <Svg>
      <path d="M9 3.5 4 6l1.5 4.5L8 9.5V20h8V9.5l2.5 1L20 6l-5-2.5a3 3 0 0 1-6 0z" />
    </Svg>
  );
}

function WalletIcon() {
  return (
    <Svg>
      <rect x="3" y="6" width="18" height="13" rx="2.5" />
      <path d="M3 10h18M16 14.5h2" />
    </Svg>
  );
}

function PeopleIcon() {
  return (
    <Svg>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14a5 5 0 0 1 3 5" />
    </Svg>
  );
}

function FlagIcon() {
  return (
    <Svg>
      <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
    </Svg>
  );
}

function GearIcon() {
  return (
    <Svg>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </Svg>
  );
}

function MoreIcon() {
  return (
    <Svg>
      <circle cx="5.5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.2" fill="currentColor" />
    </Svg>
  );
}

function CloseIcon() {
  return (
    <Svg>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  );
}
