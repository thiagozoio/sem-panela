import { pushEnabled } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";
import { voteReminders } from "@/lib/vote-reminders";

// Lembretes da votação do craque e das notas. Chamada de hora em hora pelo GitHub Actions
// (.github/workflows/lembretes-votacao.yml), para o aviso sair logo depois do jogo; a rotina
// diária da Vercel (/api/cron/avisos) também chama, caso essa não esteja ligada.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("não autorizado", { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin || !pushEnabled()) return Response.json({ ok: false, motivo: "avisos desligados (faltam variáveis)" });
  return Response.json({ ok: true, votacao: await voteReminders(admin) });
}
