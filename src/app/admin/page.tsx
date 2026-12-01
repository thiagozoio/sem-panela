import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { refresh } from "next/cache";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input, LinkButton, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addMonths, daysBetween, formatDay, todayInBrazil } from "@/lib/format";
import { subscriptionState } from "@/lib/subscription";
import { deviceLabel, devicesByPerson, summarizeDevices, type DeviceRow, type Tally } from "@/lib/device";

export const metadata: Metadata = { title: "Admin" };

type AdminGroup = { id: string; name: string; owner_email: string; members_count: number; paid_until: string; created_at: string };
type Usage = {
  users_total: number; users_7d: number; users_new_30d: number;
  groups_total: number; groups_active_30d: number; members_total: number;
  members_with_account: number; games_total: number; attendances_30d: number;
};
type Activity = { group_id: string; games_count: number; last_game: string | null } & Partial<Recent>;
// Campos da migration 20261026 (últimos 30 dias); sem ela, o card de atividade não aparece.
type Recent = {
  from_admin: boolean; games_30d: number; attendances_30d: number; players_confirming_30d: number;
  draws_30d: number; results_30d: number; payments_30d: number; ratings_30d: number;
};
const recentKeys = ["games_30d", "attendances_30d", "draws_30d", "results_30d", "payments_30d", "ratings_30d"] as const;

function sumRecent(rows: Activity[]) {
  const total = Object.fromEntries(recentKeys.map((k) => [k, 0])) as Record<(typeof recentKeys)[number], number>;
  for (const r of rows) for (const k of recentKeys) total[k] += Number(r[k] ?? 0);
  return total;
}

async function setPaidUntil(fd: FormData) {
  "use server";
  const user = await requireUser("/admin");
  if (!user.isAdmin) return;
  const current = String(fd.get("paid_until"));
  const months = Number(fd.get("months") ?? 0);
  const today = todayInBrazil();
  // Renovação conta a partir do vencimento (ou de hoje, se já venceu).
  const date = months ? addMonths(current > today ? current : today, months) : String(fd.get("date"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const supabase = await createClient();
  await supabase.rpc("admin_set_paid_until", { p_group_id: String(fd.get("group_id")), p_paid_until: date });
  refresh();
}

const tones = { ok: "green", due_soon: "amber", grace: "red", read_only: "red" } as const;
const labels = { ok: "em dia", due_soon: "vence logo", grace: "vencido", read_only: "bloqueado" } as const;

export default async function AdminPage() {
  const user = await requireUser("/admin");
  if (!user.isAdmin) notFound();
  const supabase = await createClient();
  // admin_usage/admin_group_activity vêm da migration 20261021; sem ela, o painel some.
  // admin_devices vem da migration 20261130180000; sem ela, o card de aparelhos some.
  const [{ data }, { data: usageRows }, { data: activityRows }, { data: deviceData, error: deviceError }] =
    await Promise.all([
      supabase.rpc("admin_list_groups"),
      supabase.rpc("admin_usage"),
      supabase.rpc("admin_group_activity"),
      supabase.rpc("admin_devices"),
    ]);
  const groups = (data ?? []) as AdminGroup[];
  const usage = (usageRows as Usage[] | null)?.[0];
  const activityList = (activityRows ?? []) as Activity[];
  const activity = new Map(activityList.map((a) => [a.group_id, a]));
  const hasRecent = activityList.some((a) => a.games_30d !== undefined);
  const recent = sumRecent(activityList.filter((a) => !a.from_admin));
  const today = todayInBrazil();
  const deviceRows = ((deviceData ?? []) as DeviceRow[]).filter(
    (d) => !d.from_admin && daysBetween(todayInBrazil(new Date(d.last_seen_at)), today) <= 30,
  );
  const devices = summarizeDevices(deviceRows);
  const people = devicesByPerson(deviceRows);
  const paying = groups.filter((g) => subscriptionState(g.paid_until, today).status !== "read_only").length;

  return (
    <AppShell admin>
      <PageHeader
        title="Admin"
        subtitle={`${groups.length} grupos · ${paying} ativos`}
        action={<LinkButton href="/admin/recados" variant="secondary" className="px-3 py-1.5">📣 Recado para todos</LinkButton>}
      />
      {usage && (
        <Card className="space-y-3">
          <div>
            <p className="font-semibold">Uso do site</p>
            <p className="text-sm text-neutral-600">Sem contar os grupos de admins.</p>
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Contas criadas" value={usage.users_total} hint={`+${usage.users_new_30d} em 30 dias`} />
            <Stat label="Entraram em 7 dias" value={usage.users_7d} />
            <Stat label="Grupos" value={usage.groups_total} hint={`${usage.groups_active_30d} com pelada em 30 dias`} />
            <Stat label="Jogadores" value={usage.members_total} hint={`${usage.members_with_account} com conta`} />
            <Stat label="Peladas criadas" value={usage.games_total} />
            <Stat label="Presenças em 30 dias" value={usage.attendances_30d} />
          </dl>
        </Card>
      )}
      {hasRecent && (
        <Card className="space-y-3">
          <div>
            <p className="font-semibold">O que fizeram nos últimos 30 dias</p>
            <p className="text-sm text-neutral-600">Somando os grupos de clientes. O detalhe de cada grupo está no card dele.</p>
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Peladas" value={recent.games_30d} />
            <Stat label="Presenças confirmadas" value={recent.attendances_30d} />
            <Stat label="Times sorteados" value={recent.draws_30d} />
            <Stat label="Placares lançados" value={recent.results_30d} />
            <Stat label="Pagamentos marcados" value={recent.payments_30d} />
            <Stat label="Notas dadas" value={recent.ratings_30d} />
          </dl>
        </Card>
      )}
      {!deviceError && (
        <Card className="space-y-3">
          <div>
            <p className="font-semibold">Aparelhos e navegadores</p>
            <p className="text-sm text-neutral-600">
              Pessoas que entraram nos últimos 30 dias ({devices.people}), sem contar os admins. Quem usa mais de um
              aparelho conta em cada um.
            </p>
          </div>
          {devices.people === 0 ? (
            <p className="text-sm text-neutral-600">Ainda ninguém. Aparece aqui quando os jogadores abrirem o app.</p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <TallyList title="Sistema" items={devices.os} total={devices.people} />
                <TallyList title="Navegador" items={devices.browser} total={devices.people} />
                <TallyList title="Como abre" items={devices.mode} total={devices.people} />
              </div>
              <details>
                <summary className="cursor-pointer text-sm font-medium">Ver por pessoa</summary>
                <ul className="mt-2 divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
                  {people.map((p) => (
                    <li key={p.user_id} className="py-2">
                      <p className="font-medium">
                        {p.name || "Sem nome"}
                        {p.groups && <span className="font-normal text-neutral-600"> · {p.groups}</span>}
                      </p>
                      {p.devices.map((d) => (
                        <p key={`${d.os}-${d.browser}-${d.mode}`} className="text-neutral-600">
                          {deviceLabel(d)} · {formatDay(todayInBrazil(new Date(d.last_seen_at)))}
                        </p>
                      ))}
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </Card>
      )}
      {groups.map((g) => {
        const state = subscriptionState(g.paid_until, today);
        const act = activity.get(g.id);
        return (
          <Card key={g.id} className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{g.name}</p>
                <p className="text-sm text-neutral-600">
                  {g.owner_email} · {g.members_count} jogadores
                </p>
                {usage && (
                  <p className="text-sm text-neutral-600">
                    {act?.last_game
                      ? `${act.games_count} peladas · última em ${formatDay(todayInBrazil(new Date(act.last_game)))}`
                      : "nenhuma pelada ainda"}
                  </p>
                )}
                {act?.games_30d !== undefined && (
                  <p className="text-sm text-neutral-600">
                    30 dias: {act.attendances_30d} presenças ({act.players_confirming_30d} jogadores) ·{" "}
                    {act.draws_30d}/{act.games_30d} sorteios · {act.results_30d} placares ·{" "}
                    {act.payments_30d} pagamentos · {act.ratings_30d} notas
                  </p>
                )}
                <p className="text-sm">Pago até <strong>{formatDay(g.paid_until)}</strong></p>
              </div>
              <Badge tone={tones[state.status]}>{labels[state.status]}</Badge>
            </div>
            <form action={setPaidUntil} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="group_id" value={g.id} />
              <input type="hidden" name="paid_until" value={g.paid_until} />
              <Button name="months" value="1" className="px-3 py-1.5">+1 mês</Button>
              <Button name="months" value="12" variant="secondary" className="px-3 py-1.5">+12 meses</Button>
              <Input name="date" type="date" defaultValue={g.paid_until} className="w-auto py-1.5" />
              <Button name="months" value="0" variant="ghost" className="px-3 py-1.5">Definir data</Button>
            </form>
          </Card>
        );
      })}
    </AppShell>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div>
      <dt className="text-sm text-neutral-600">{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
      {hint && <dd className="text-xs text-neutral-600">{hint}</dd>}
    </div>
  );
}

function TallyList({ title, items, total }: { title: string; items: Tally; total: number }) {
  return (
    <div>
      <p className="text-sm text-neutral-600">{title}</p>
      <ul className="mt-1 space-y-0.5 text-sm">
        {items.map((i) => (
          <li key={i.label} className="flex justify-between gap-2">
            <span>{i.label}</span>
            <span className="font-semibold">
              {i.users} <span className="font-normal text-neutral-600">({Math.round((i.users / total) * 100)}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
