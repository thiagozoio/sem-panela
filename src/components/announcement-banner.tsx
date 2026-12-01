import "server-only";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Announcement } from "@/lib/announcements";
import { AnnouncementCard } from "./announcement-card";

/**
 * Recado do dono do app no topo das telas logadas. Mostra o mais novo que a pessoa ainda não
 * fechou. Sem a migration 20261201000000_recados.sql a função não existe e nada aparece.
 */
export async function AnnouncementBanner() {
  const session = await getSessionUser();
  if (!session) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_announcements");
  if (error) return null;
  const latest = (data as Announcement[] | null)?.[0];
  if (!latest) return null;
  return <AnnouncementCard key={latest.id} announcement={latest} />;
}
