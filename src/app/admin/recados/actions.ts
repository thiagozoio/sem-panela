"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPush } from "@/lib/push";
import { BODY_MAX, TITLE_MAX, endsAt, parseAudience, type Audience } from "@/lib/announcements";

/** Contas que recebem a notificação no celular, conforme o público do recado. */
async function pushTargets(audience: Audience): Promise<string[]> {
  const admin = createAdminClient();
  if (!admin) return [];
  if (audience === "organizadores") {
    const { data } = await admin
      .from("members")
      .select("user_id")
      .eq("active", true)
      .eq("is_organizer", true)
      .not("user_id", "is", null);
    return (data ?? []).map((m) => m.user_id as string);
  }
  const { data } = await admin.from("push_subscriptions").select("user_id");
  return (data ?? []).map((s) => s.user_id as string);
}

export async function createAnnouncement(fd: FormData) {
  const user = await requireUser("/admin/recados");
  if (!user.isAdmin) return;
  const title = String(fd.get("title") ?? "").trim().slice(0, TITLE_MAX);
  const body = String(fd.get("body") ?? "").trim().slice(0, BODY_MAX);
  if (!title) redirect("/admin/recados?erro=titulo");
  const audience = parseAudience(fd.get("audience"));
  const push = fd.get("push") === "on";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .insert({ title, body, audience, ends_at: endsAt(Number(fd.get("days") ?? 7)), created_by: user.id })
    .select("id")
    .single<{ id: number }>();
  if (error || !data) redirect("/admin/recados?erro=salvar");

  let devices: number | null = null;
  if (push) {
    devices = await sendPush(await pushTargets(audience), {
      title,
      body: body.length > 180 ? `${body.slice(0, 177)}…` : body || "Toque para ver o recado.",
      url: "/grupos",
      tag: `recado-${data.id}`,
    });
    await supabase.from("announcements").update({ pushed_devices: devices }).eq("id", data.id);
  }
  redirect(`/admin/recados?enviado=${devices ?? "sem-push"}`);
}

/** Tira o recado do ar (some para quem ainda não fechou). */
export async function archiveAnnouncement(fd: FormData) {
  const user = await requireUser("/admin/recados");
  if (!user.isAdmin) return;
  const supabase = await createClient();
  await supabase
    .from("announcements")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", Number(fd.get("id")));
  refresh();
}

export async function deleteAnnouncement(fd: FormData) {
  const user = await requireUser("/admin/recados");
  if (!user.isAdmin) return;
  const supabase = await createClient();
  await supabase.from("announcements").delete().eq("id", Number(fd.get("id")));
  refresh();
}
