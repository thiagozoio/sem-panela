import type { Metadata } from "next";
import Link from "next/link";
import { KIND_LABEL } from "@/lib/members";
import { Badge, Button, Card, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import { getGroupContext } from "@/lib/groups";
import { positionInfo, positionOf, positionOptions, sportOf, type Sport } from "@/lib/sports";
import { formatPhone, whatsappTo } from "@/lib/matches";
import type { Member } from "@/lib/types";
import { apartRules } from "@/lib/apart";
import { birthdayOf, formatBirthday } from "@/lib/birthday";
import { BirthdayFields } from "@/components/birthday-fields";
import { addApartRule, addMember, removeApartRule, setMemberActive, updateMember } from "../actions";
import { AccessLinkButton } from "./access-link-button";
import { OrganizerButton } from "./organizer-button";
import { UnlinkButton } from "./unlink-button";

export const metadata: Metadata = { title: "Jogadores" };

const SKILLS = [
  [1, "1 · Iniciante"],
  [2, "2 · Fraco"],
  [3, "3 · Médio"],
  [4, "4 · Bom"],
  [5, "5 · Craque"],
] as const;

function MemberFields({ member, sport, isNew = false }: { member?: Member; sport: Sport; isNew?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2">
        <Field label="Nome">
          <Input name="name" defaultValue={member?.name} maxLength={60} required />
        </Field>
      </div>
      <Field label="Posição">
        <Select name="position" defaultValue={positionOf(sport, member?.position ?? "linha")}>
          {positionOptions(sport).map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </Select>
      </Field>
      <Field label="Nível">
        <Select name="skill" defaultValue={member?.skill ?? 3}>
          {SKILLS.map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
      </Field>
      <div className="col-span-2">
        <Field label="Telefone (WhatsApp)" hint="Opcional. Só os organizadores veem.">
          <Input name="phone" type="tel" inputMode="tel" defaultValue={member?.phone} placeholder="(47) 99999-9999" maxLength={30} />
        </Field>
      </div>
      <div className="col-span-2">
        <BirthdayFields
          value={member ? birthdayOf(member) : null}
          hint="Opcional. Só dia e mês. A turma vê na semana do aniversário. O jogador também pode colocar no Perfil."
        />
      </div>
      <div className="col-span-2">
        <Field label="Tipo">
          <Select name="kind" defaultValue={member?.kind ?? "avulso"}>
            <option value="mensalista">Mensalista</option>
            <option value="avulso">Avulso (paga por jogo)</option>
            <option value="socio">Sócio (só paga a mensalidade, não joga)</option>
            {isNew && <option value="convidado">Convidado (só o próximo jogo, não paga)</option>}
          </Select>
        </Field>
      </div>
      <div className="col-span-2">
        <Field label="Pagamento" hint="Isento joga sem pagar e não aparece na cobrança do Financeiro.">
          <Select name="exempt" defaultValue={member?.exempt ? "1" : "0"}>
            <option value="0">Paga normalmente</option>
            <option value="1">Isento (não paga)</option>
          </Select>
        </Field>
      </div>
    </div>
  );
}

export default async function PlayersPage({ params, searchParams }: PageProps<"/g/[id]/jogadores">) {
  const { id } = await params;
  const { nome } = await searchParams;
  const repeated = typeof nome === "string" ? nome.slice(0, 60) : "";
  const { supabase, group, members, me, isOrganizer, readOnly } = await getGroupContext(id);
  // Convidados de um jogo só não entram na lista de jogadores do grupo.
  const active = members.filter((m) => m.active && !m.guest);
  const inactive = members.filter((m) => !m.active && !m.guest);
  const canEdit = isOrganizer && !readOnly;
  const sport = sportOf(group.sport);
  const nameOf = new Map(members.map((m) => [m.id, m.name]));
  const rules = isOrganizer
    ? (await apartRules(supabase, group.id)).filter((r) => nameOf.has(r.member_a) && nameOf.has(r.member_b))
    : [];

  return (
    <div className="space-y-4">
      {repeated && canEdit && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
          Já tem um jogador chamado <b>{repeated}</b> no grupo. Use um nome diferente (por exemplo com o sobrenome) para não
          ficar dois iguais.
        </p>
      )}
      {me && !me.guest && (
        <Link
          href={`/g/${group.id}/card/${me.id}`}
          className="flex items-center gap-3 rounded-2xl bg-[#0b0b0d] p-4 text-white shadow-sm ring-1 ring-[#232327]"
        >
          <span className="text-2xl">🪪</span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">Meu card de jogador</span>
            <span className="block text-xs text-white/70">Seus números na pelada, com foto e camisa, para compartilhar.</span>
          </span>
          <span className="text-sm font-semibold text-[#facc15]">Ver</span>
        </Link>
      )}
      <Card className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Jogadores ({active.length})</h2>
          {isOrganizer && <span className="text-xs text-neutral-500">O nível dos jogadores só você vê.</span>}
        </div>
        <ul className="divide-y divide-neutral-100">
          {active.map((m) => (
            <li key={m.id} className="py-2">
              {canEdit ? (
                <details>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                    <PlayerSummary member={m} sport={sport} showSkill />
                    <span className="flex shrink-0 items-center gap-3 text-xs text-pitch-700">
                      <Link href={`/g/${group.id}/card/${m.id}`} className="font-semibold">
                        card
                      </Link>
                      editar
                    </span>
                  </summary>
                  {m.phone && <PhoneLink phone={m.phone} className="mt-2" />}
                  <form action={updateMember} className="mt-3 space-y-3 rounded-xl bg-neutral-50 p-3">
                    <input type="hidden" name="group_id" value={group.id} />
                    <input type="hidden" name="member_id" value={m.id} />
                    <MemberFields member={m} sport={sport} />
                    <div className="flex flex-wrap gap-2">
                      <SubmitButton>Salvar</SubmitButton>
                      {!m.is_organizer && (
                        <Button variant="danger" formAction={setMemberActive} name="active" value="0">
                          Tirar do grupo
                        </Button>
                      )}
                    </div>
                  </form>
                  {!m.is_organizer && (
                    <div className="mt-2 rounded-xl bg-neutral-50 p-3">
                      <AccessLinkButton memberId={m.id} memberName={m.name} groupName={group.name} phone={m.phone} />
                    </div>
                  )}
                  <div className="mt-2 rounded-xl bg-neutral-50 p-3">
                    {m.user_id ? (
                      <div className="space-y-3">
                        <OrganizerButton memberId={m.id} isOrganizer={m.is_organizer} isMe={m.id === me?.id} />
                        {m.is_organizer ? (
                          m.id !== me?.id && (
                            <p className="text-xs text-neutral-500">
                              Entrou a pessoa errada nesse nome? Tire de organizador e depois desligue a conta.
                            </p>
                          )
                        ) : (
                          <UnlinkButton memberId={m.id} memberName={m.name} />
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-neutral-500">Para virar organizador, a pessoa precisa entrar primeiro (pelo convite ou pelo acesso acima).</p>
                    )}
                  </div>
                </details>
              ) : (
                <Link href={`/g/${group.id}/card/${m.id}`} className="flex items-center justify-between gap-2">
                  <PlayerSummary member={m} sport={sport} showSkill={false} />
                  <span className="shrink-0 text-xs font-semibold text-pitch-700">ver card</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
        {canEdit && (
          <p className="text-xs text-neutral-500">
            Organizadores podem mexer na lista, nos times e no financeiro. Pode ter mais de um. Para passar a pelada para outra
            pessoa, torne ela organizadora e depois deixe de ser.
          </p>
        )}
      </Card>

      {canEdit && (
        <Card>
          <details>
            <summary className="cursor-pointer font-semibold">+ Cadastrar jogador ou convidado</summary>
            <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
              É só para um jogo, porque vai faltar gente? Escolha o tipo <b>Convidado</b> abaixo ou use “Adicionar convidado”
              na aba{" "}
              <Link href={`/g/${group.id}`} className="font-semibold underline">
                Jogo
              </Link>
              . Convidado não vira jogador do grupo e não paga.
            </p>
            <p className="mt-2 text-sm text-neutral-600">
              Para quem ainda não entrou pelo link. Depois é só abrir o jogador e tocar em “Enviar acesso pelo WhatsApp”: ele entra sem e-mail. Quem preferir pode entrar pelo convite e escolher o próprio nome.
            </p>
            <form action={addMember} className="mt-3 space-y-3">
              <input type="hidden" name="group_id" value={group.id} />
              <MemberFields sport={sport} isNew />
              <SubmitButton className="w-full">Cadastrar</SubmitButton>
            </form>
          </details>
        </Card>
      )}

      {isOrganizer && (
        <Card className="space-y-3">
          <div>
            <h2 className="font-semibold">Regras do sorteio</h2>
            <p className="mt-1 text-sm text-neutral-600">
              O sorteio já equilibra os times pelo nível (as estrelas) e pela posição. Aqui você escolhe quem não pode cair no
              mesmo time. Vale para “Sortear times” e para distribuir os times fixos. Só os organizadores veem.
            </p>
          </div>
          {rules.length > 0 && (
            <ul className="divide-y divide-neutral-100">
              {rules.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <b>{nameOf.get(r.member_a)}</b> e <b>{nameOf.get(r.member_b)}</b> não jogam juntos
                  </span>
                  {canEdit && (
                    <form action={removeApartRule}>
                      <input type="hidden" name="group_id" value={group.id} />
                      <input type="hidden" name="rule_id" value={r.id} />
                      <Button variant="ghost" className="px-3 py-1.5">
                        Tirar
                      </Button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canEdit && active.length >= 2 && (
            <form action={addApartRule} className="space-y-2 rounded-xl bg-neutral-50 p-3">
              <input type="hidden" name="group_id" value={group.id} />
              <div className="grid grid-cols-2 gap-2">
                <Select name="member_a" required defaultValue="" aria-label="Primeiro jogador">
                  <option value="" disabled>Jogador</option>
                  {active.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </Select>
                <Select name="member_b" required defaultValue="" aria-label="Segundo jogador">
                  <option value="" disabled>Não joga com…</option>
                  {active.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </Select>
              </div>
              <SubmitButton variant="secondary" className="w-full" pendingText="Salvando…">
                + Não podem jogar no mesmo time
              </SubmitButton>
            </form>
          )}
        </Card>
      )}

      {canEdit && inactive.length > 0 && (
        <Card className="space-y-2">
          <h2 className="font-semibold text-neutral-600">Fora do grupo</h2>
          <ul className="divide-y divide-neutral-100">
            {inactive.map((m) => (
              <li key={m.id} className="flex items-center justify-between py-2 text-sm">
                <span>{m.name}</span>
                <form action={setMemberActive}>
                  <input type="hidden" name="group_id" value={group.id} />
                  <input type="hidden" name="member_id" value={m.id} />
                  <Button variant="ghost" name="active" value="1" className="px-3 py-1.5">
                    Voltar
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function PlayerSummary({ member, sport, showSkill }: { member: Member; sport: Sport; showSkill: boolean }) {
  const position = positionInfo(sport, member.position);
  const birthday = birthdayOf(member);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium">{member.name}</span>
      {position && <Badge tone={position.value === "goleiro" ? "amber" : "neutral"}>{position.label.toLowerCase()}</Badge>}
      <Badge tone={member.kind === "avulso" ? "neutral" : "green"}>{KIND_LABEL[member.kind] ?? member.kind}</Badge>
      {member.exempt && <Badge tone="amber">isento</Badge>}
      {birthday && <span className="text-xs text-neutral-500" title="Aniversário">🎂 {formatBirthday(birthday)}</span>}
      {member.is_organizer && <Badge>organizador</Badge>}
      {!member.user_id && <Badge>sem conta</Badge>}
      {showSkill && <span className="text-amber-600">{"★".repeat(member.skill)}</span>}
    </div>
  );
}

function PhoneLink({ phone, className = "" }: { phone: string; className?: string }) {
  const href = whatsappTo(phone);
  const label = `📞 ${formatPhone(phone)}`;
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={`block text-sm font-medium text-pitch-700 ${className}`}>
      {label} · WhatsApp
    </a>
  ) : (
    <p className={`text-sm text-neutral-600 ${className}`}>{label}</p>
  );
}
