import { redirect } from "next/navigation";
import { getGroupContext } from "@/lib/groups";

/** "Meu card": vai para o card de quem abriu; quem não joga no grupo (admin) vai para Jogadores. */
export default async function MyCardPage({ params }: PageProps<"/g/[id]/card">) {
  const { id } = await params;
  const { me } = await getGroupContext(id);
  redirect(me ? `/g/${id}/card/${me.id}` : `/g/${id}/jogadores`);
}
