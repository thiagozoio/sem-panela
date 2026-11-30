import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { AppShell } from "@/components/app-shell";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import { PushToggle } from "@/components/push-toggle";
import { SupportCard } from "@/components/support";
import { InstallApp } from "@/components/install-app";
import { getCurrentUser, getSessionUser, safeNext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isLinkEmail } from "@/lib/player-link";
import { pushEnabled, VAPID_PUBLIC_KEY } from "@/lib/push";
import { PasswordForm } from "./password-form";
import { APP_NAME } from "@/lib/brand";
import { BirthdayFields } from "@/components/birthday-fields";
import { birthdayOf, parseBirthday } from "@/lib/birthday";

export const metadata: Metadata = { title: "Perfil" };

async function saveProfile(formData: FormData) {
  "use server";
  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  const next = safeNext(formData.get("next"));
  if (!name) return;
  const session = await getSessionUser();
  if (!session) redirect("/login");
  const supabase = await createClient();
  await supabase.from("profiles").update({ name }).eq("id", session.id);
  // Aniversário: vale para todas as peladas da pessoa (sem a migração 20261130000000 não faz nada).
  if (formData.has("birth_day")) {
    const b = parseBirthday(formData.get("birth_day"), formData.get("birth_month"));
    await supabase.rpc("set_my_birthday", { p_day: b?.day ?? null, p_month: b?.month ?? null });
  }
  refresh();
  redirect(next);
}

export default async function ProfilePage({ searchParams }: PageProps<"/perfil">) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/perfil");
  const { next, senha } = await searchParams;
  const wantsPassword = senha === "1";
  const canHavePassword = !!user.email && !isLinkEmail(user.email);
  // Quem entrou com Google já chega com o nome da conta como sugestão.
  let suggested = user.name;
  if (!suggested) {
    const { data } = await (await createClient()).auth.getClaims();
    const meta = data?.claims?.user_metadata as { full_name?: string; name?: string } | undefined;
    suggested = (meta?.full_name ?? meta?.name ?? "").slice(0, 60);
  }
  // Aniversário fica no cadastro de jogador: só aparece para quem já está em alguma pelada.
  const { data: memberRows, error: birthdayError } = await (await createClient())
    .from("members")
    .select("birth_day, birth_month")
    .eq("user_id", user.id)
    .order("birth_day", { ascending: true, nullsFirst: false })
    .limit(1);
  const showBirthday = !birthdayError && !!memberRows?.length;
  const birthday = memberRows?.[0] ? birthdayOf(memberRows[0]) : null;

  return (
    <AppShell admin={user.isAdmin}>
      <PageHeader title={user.name ? "Seu perfil" : "Como te chamam na pelada?"} subtitle={isLinkEmail(user.email) ? "Você entra pelo link que o organizador mandou." : user.email} />
      <Card>
        <form action={saveProfile} className="space-y-4">
          <input type="hidden" name="next" value={safeNext(next)} />
          <Field label="Nome ou apelido">
            <Input name="name" defaultValue={suggested} placeholder="Ex.: Juninho" maxLength={60} required autoFocus={!wantsPassword || !user.name} />
          </Field>
          {showBirthday && (
            <div id="aniversario" className="scroll-mt-20">
              <BirthdayFields
                value={birthday}
                label="Aniversário (opcional)"
                hint="Só dia e mês, sem o ano. A turma vê na semana do seu aniversário e recebe um aviso no dia para mandar os parabéns."
              />
            </div>
          )}
          <SubmitButton className="w-full">Salvar</SubmitButton>
        </form>
      </Card>
      {user.name && canHavePassword && (
        <Card className="space-y-3">
          <div>
            <h2 className="font-semibold">Senha</h2>
            <p className="text-sm text-neutral-600">
              {wantsPassword
                ? "Crie uma senha nova para entrar com o seu e-mail."
                : "Opcional. Com uma senha, você entra com e-mail e senha, sem esperar o código chegar. Serve também para trocar a senha que já tem."}
            </p>
          </div>
          <PasswordForm email={user.email} focus={wantsPassword} />
        </Card>
      )}
      {user.name && pushEnabled() && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Avisos no celular</h2>
          <PushToggle publicKey={VAPID_PUBLIC_KEY} variant="settings" />
        </Card>
      )}
      {user.name && (
        <Card className="space-y-2">
          <h2 className="font-semibold">App no celular</h2>
          <p className="text-sm text-neutral-600">Salve o {APP_NAME} na tela inicial para abrir direto, em tela cheia, como um aplicativo.</p>
          <InstallApp compact />
        </Card>
      )}
      {user.name && <SupportCard />}
    </AppShell>
  );
}
