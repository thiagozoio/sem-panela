import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui";
import { PlayerCard } from "@/components/player-card";
import { CARD_PERIODS, periodOf } from "@/lib/player-card";
import { loadCard } from "../data";
import { CardEditor } from "../card-editor";
import { ShareCard } from "../share-card";

export const metadata: Metadata = { title: "Card do jogador" };

export default async function PlayerCardPage({ params, searchParams }: PageProps<"/g/[id]/card/[memberId]">) {
  const { id, memberId } = await params;
  const period = periodOf((await searchParams).p);
  const { group, member, me, isOrganizer, readOnly, card, members } = await loadCard(id, memberId, period);
  const self = me?.id === member.id;
  const canEdit = (self || isOrganizer) && !readOnly;
  const base = `/g/${group.id}/card/${member.id}`;
  const others = members.filter((m) => m.active && !m.guest && m.id !== member.id);
  const slug = member.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{self ? "Meu card" : `Card de ${member.name}`}</h2>
        <Link href={`/g/${group.id}/jogadores`} className="text-sm font-medium text-pitch-700">
          Jogadores
        </Link>
      </div>

      <nav className="flex rounded-xl bg-neutral-100 p-1 text-sm font-semibold">
        {CARD_PERIODS.map((p) => (
          <Link
            key={p.value}
            href={p.value === "ano" ? base : `${base}?p=${p.value}`}
            replace
            scroll={false}
            className={`flex-1 rounded-lg py-1.5 text-center ${p.value === period ? "bg-surface text-pitch-700 shadow-sm" : "text-neutral-600"}`}
          >
            {p.label}
          </Link>
        ))}
      </nav>

      <PlayerCard {...card} />

      <ShareCard
        src={`${base}/imagem${period === "ano" ? "" : `?p=${period}`}`}
        fileName={`card-${slug || "jogador"}.png`}
        text={`Meu card no ${group.name} ⚽`}
      />

      <p className="text-xs text-neutral-500">
        Os números saem do que a turma já marca no app: placar, times, gols, voto no craque e notas. Craque e nota entram quando a
        votação do jogo fecha (48 horas depois do início).
      </p>

      {canEdit && (
        <Card className="space-y-3">
          <h3 className="font-semibold">{self ? "Sua foto e número" : `Foto e número de ${member.name}`}</h3>
          <CardEditor groupId={group.id} memberId={member.id} number={card.number} photoUrl={card.photoUrl} self={self} />
        </Card>
      )}

      {isOrganizer && (
        <p className="text-xs text-neutral-500">
          O escudo e a cor do card são da pelada: mude em{" "}
          <Link href={`/g/${group.id}/config#card`} className="font-semibold text-pitch-700 underline">
            Ajustes
          </Link>
          .
        </p>
      )}

      {others.length > 0 && (
        <Card className="space-y-2">
          <h3 className="font-semibold">Ver o card de</h3>
          <div className="flex flex-wrap gap-2">
            {others.map((m) => (
              <Link key={m.id} href={`/g/${group.id}/card/${m.id}`} className="rounded-full bg-neutral-100 px-3 py-1 text-sm">
                {m.name}
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
