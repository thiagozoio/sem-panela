"use server";

import { getSessionUser } from "./auth";
import { createClient } from "./supabase/server";

/** O usuário fechou o recado: não aparece mais para ele (em nenhum aparelho). */
export async function dismissAnnouncement(id: number): Promise<void> {
  const session = await getSessionUser();
  if (!session || !Number.isSafeInteger(id)) return;
  const supabase = await createClient();
  await supabase.from("announcement_dismissals").upsert(
    { announcement_id: id, user_id: session.id },
    { onConflict: "announcement_id,user_id", ignoreDuplicates: true },
  );
}
