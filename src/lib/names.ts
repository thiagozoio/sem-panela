/** Nome comparável: sem diferença de maiúsculas, acentos e espaços (igual a public.name_key no banco). */
export function nameKey(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** Já existe outro jogador do grupo (ativo, não convidado) com esse nome? */
export function sameNameTaken(
  name: string,
  members: { id: string; name: string; active: boolean; guest?: boolean | null }[],
  exceptId?: string,
): boolean {
  const key = nameKey(name);
  return members.some((m) => m.id !== exceptId && m.active && !m.guest && nameKey(m.name) === key);
}
