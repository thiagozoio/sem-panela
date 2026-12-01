import { WhatsAppLink } from "@/components/share";
import { buttonStyles } from "@/components/ui";
import { birthdayWhen, congratsMessage, type BirthdayEntry } from "@/lib/birthday";
import { whatsappLink } from "@/lib/format";
import { whatsappTo } from "@/lib/matches";
import type { Member } from "@/lib/types";

/** Card "Semana de aniversário" da aba Jogo, com o botão de mandar os parabéns no WhatsApp. */
export function BirthdayCard({ entries, me, groupName }: { entries: BirthdayEntry[]; me: Member | null; groupName: string }) {
  if (!entries.length) return null;
  const today = entries.some((e) => e.days === 0);
  return (
    <section
      className={`space-y-3 rounded-2xl p-4 shadow-sm ring-1 ${
        today ? "bg-amber-50 ring-amber-200" : "bg-surface ring-black/5"
      }`}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">🎂 Semana de aniversário</p>
      <ul className="space-y-3">
        {entries.map(({ member, days, date }) => {
          const isMe = member.id === me?.id;
          const text = congratsMessage(member.name, groupName);
          // O organizador tem o telefone: manda direto para a pessoa. Os outros escolhem a conversa.
          const href = (!isMe && member.phone && whatsappTo(member.phone, text)) || whatsappLink(text);
          return (
            <li key={member.id} className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{days <= 0 ? `Parabéns, ${member.name}! 🎉` : member.name}</p>
                <p className="text-sm text-neutral-600">{line(days, date, isMe)}</p>
              </div>
              {!isMe && days <= 0 && (
                <WhatsAppLink href={href} className={`${buttonStyles.secondary} px-3 py-1.5 text-sm`}>
                  🎉 Mandar parabéns
                </WhatsAppLink>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function line(days: number, date: string, isMe: boolean): string {
  const when = birthdayWhen(days, date);
  if (days === 0) return isMe ? "A turma toda deseja um feliz aniversário. Bom jogo!" : "Hoje é aniversário. Mande os parabéns!";
  if (days < 0) return `Fez aniversário ${when.replace(/^Foi /, "").toLowerCase()}.`;
  const lower = when.charAt(0).toLowerCase() + when.slice(1);
  return isMe ? `Seu aniversário é ${lower}.` : `Aniversário ${lower}.`;
}
