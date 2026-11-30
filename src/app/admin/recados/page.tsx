import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Field, Input, PageHeader, Select, inputStyles } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import { AnnouncementCard } from "@/components/announcement-card";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { pushEnabled } from "@/lib/push";
import { formatDay, todayInBrazil } from "@/lib/format";
import {
  AUDIENCE_LABELS,
  BODY_MAX,
  DURATIONS,
  TITLE_MAX,
  announcementStatus,
  parseAudience,
} from "@/lib/announcements";
import { archiveAnnouncement, createAnnouncement, deleteAnnouncement } from "./actions";

export const metadata: Metadata = { title: "Recado para todos" };

type Row = {
  id: number; title: string; body: string; audience: string; ends_at: string | null;
  archived_at: string | null; pushed_devices: number | null; created_at: string;
  announcement_dismissals: { count: number }[];
};

const statusBadge = {
  no_ar: { tone: "green", label: "no ar" },
  encerrado: { tone: "neutral", label: "encerrado" },
  tirado: { tone: "neutral", label: "tirado do ar" },
} as const;

const day = (iso: string) => formatDay(todayInBrazil(new Date(iso)));

export default async function AnnouncementsPage({ searchParams }: PageProps<"/admin/recados">) {
  const user = await requireUser("/admin/recados");
  if (!user.isAdmin) notFound();
  const { enviado, erro } = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select("*, announcement_dismissals(count)")
    .order("created_at", { ascending: false })
    .limit(30);
  const rows = (data ?? []) as Row[];
  const canPush = pushEnabled();

  return (
    <AppShell admin>
      <PageHeader
        title="Recado para todos"
        subtitle="Aparece no topo do app até a pessoa fechar."
        action={<Link href="/admin" className="text-sm font-semibold text-pitch-700">← Admin</Link>}
      />

      {error && (
        <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Falta rodar a migration 20261201000000_recados.sql no Supabase.
        </p>
      )}
      {enviado && (
        <p className="rounded-2xl bg-pitch-50 p-3 text-sm text-pitch-900 ring-1 ring-pitch-100">
          Recado publicado.
          {enviado !== "sem-push" && ` Notificação enviada para ${enviado} aparelho(s).`}
        </p>
      )}
      {erro && (
        <p className="rounded-2xl bg-red-50 p-3 text-sm text-red-900 ring-1 ring-red-200">
          {erro === "titulo" ? "Escreva um título." : "Não deu para salvar o recado. Tente de novo."}
        </p>
      )}

      {!error && (
        <Card>
          <form action={createAnnouncement} className="space-y-3">
            <Field label="Título" hint={`Até ${TITLE_MAX} letras. Ex.: Novidade no app!`}>
              <Input name="title" required maxLength={TITLE_MAX} placeholder="Novidade no Coletinho" />
            </Field>
            <Field label="Mensagem" hint={`Até ${BODY_MAX} letras. Links https:// viram clicáveis.`}>
              <textarea name="body" rows={4} maxLength={BODY_MAX} className={inputStyles} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Para quem">
                <Select name="audience" defaultValue="todos">
                  {Object.entries(AUDIENCE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Fica no ar por">
                <Select name="days" defaultValue="7">
                  {DURATIONS.map((d) => (
                    <option key={d.days} value={d.days}>{d.label}</option>
                  ))}
                </Select>
              </Field>
            </div>
            {canPush ? (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="push" className="mt-0.5 h-4 w-4 accent-pitch-700" />
                <span>
                  Mandar também como notificação no celular
                  <span className="block text-xs text-neutral-500">Só chega em quem ligou os avisos do app.</span>
                </span>
              </label>
            ) : (
              <p className="text-xs text-neutral-500">Notificação no celular desligada (faltam as chaves de push na Vercel).</p>
            )}
            <SubmitButton pendingText="Publicando…">Publicar recado</SubmitButton>
          </form>
        </Card>
      )}

      {rows.map((r) => {
        const status = announcementStatus(r);
        const closed = r.announcement_dismissals?.[0]?.count ?? 0;
        return (
          <Card key={r.id} className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-sm text-neutral-600">
              <span>
                {day(r.created_at)} · {AUDIENCE_LABELS[parseAudience(r.audience)]}
              </span>
              <Badge tone={statusBadge[status].tone}>{statusBadge[status].label}</Badge>
            </div>
            <AnnouncementCard announcement={r} preview />
            <p className="text-sm text-neutral-600">
              {closed} pessoa(s) já fecharam
              {r.pushed_devices !== null && ` · notificação em ${r.pushed_devices} aparelho(s)`}
              {status === "no_ar" && (r.ends_at ? ` · sai do ar em ${day(r.ends_at)}` : " · fica até você tirar")}
            </p>
            <div className="flex gap-2">
              {status === "no_ar" && (
                <form action={archiveAnnouncement}>
                  <input type="hidden" name="id" value={r.id} />
                  <Button variant="secondary" className="px-3 py-1.5">Tirar do ar</Button>
                </form>
              )}
              <form action={deleteAnnouncement}>
                <input type="hidden" name="id" value={r.id} />
                <Button variant="ghost" className="px-3 py-1.5 text-red-700">Apagar</Button>
              </form>
            </div>
          </Card>
        );
      })}
    </AppShell>
  );
}
