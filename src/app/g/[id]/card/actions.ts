"use server";

import { refresh } from "next/cache";
import { getGroupContext } from "@/lib/groups";
import { createAdminClient, type AdminClient } from "@/lib/supabase/admin";
import { accentOf, parseShirtNumber } from "@/lib/player-card";

// Foto, número da camisa, escudo e cor do card. O Storage e essas colunas só aceitam gravação
// com a chave secreta: a permissão é conferida aqui (o próprio jogador ou o organizador; escudo e
// cor só o organizador) e com a assinatura em dia.

const BUCKET = "cards";
const MAX_BYTES = 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png" };

export type CardFormState = { error?: string; ok?: boolean };

function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").trim();
}

function imageOf(fd: FormData, key: string): File | null {
  const f = fd.get(key);
  return f instanceof File && f.size > 0 ? f : null;
}

/** Caminho do arquivo dentro do bucket, a partir da URL pública salva. */
function pathOf(url: string | null | undefined): string | null {
  const marker = `/object/public/${BUCKET}/`;
  const i = url?.indexOf(marker) ?? -1;
  return url && i >= 0 ? decodeURIComponent(url.slice(i + marker.length).split("?")[0]) : null;
}

async function upload(admin: AdminClient, folder: string, id: string, file: File): Promise<string | { error: string }> {
  const ext = TYPES[file.type];
  if (!ext) return { error: "Mande uma foto em JPG ou PNG." };
  if (file.size > MAX_BYTES) return { error: "A imagem ficou grande demais. Tente outra foto." };
  const path = `${folder}/${id}-${Date.now()}.${ext}`;
  const { error } = await admin.storage.from(BUCKET).upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
  if (error) return { error: "Não deu para salvar a imagem. Tente de novo." };
  return admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

async function removeOld(admin: AdminClient, url: string | null | undefined) {
  const path = pathOf(url);
  if (path) await admin.storage.from(BUCKET).remove([path]);
}

/** Foto e número da camisa: o próprio jogador ou o organizador. */
export async function saveCardInfo(_prev: CardFormState, fd: FormData): Promise<CardFormState> {
  const groupId = str(fd, "group_id");
  const memberId = str(fd, "member_id");
  const { members, me, isOrganizer, readOnly } = await getGroupContext(groupId);
  const member = members.find((m) => m.id === memberId && !m.guest);
  if (!member || !(isOrganizer || me?.id === memberId)) return { error: "Você só pode mudar o seu card." };
  if (readOnly) return { error: "A assinatura da pelada está vencida. Fale com o organizador." };
  const admin = createAdminClient();
  if (!admin) return { error: "Função indisponível no momento." };

  const raw = str(fd, "shirt_number");
  const number = parseShirtNumber(raw);
  if (raw && number == null) return { error: "O número da camisa vai de 0 a 99." };
  const fields: { shirt_number: number | null; photo_url?: string | null } = { shirt_number: number };

  const photo = imageOf(fd, "photo");
  if (photo) {
    const url = await upload(admin, "jogadores", member.id, photo);
    if (typeof url !== "string") return url;
    fields.photo_url = url;
  } else if (str(fd, "remove_photo") === "1") {
    fields.photo_url = null;
  }

  const { error } = await admin.from("members").update(fields).eq("id", member.id).eq("group_id", groupId);
  if (error) {
    if (typeof fields.photo_url === "string") await removeOld(admin, fields.photo_url);
    return { error: "Não deu para salvar. A atualização do banco (card do jogador) já foi rodada?" };
  }
  if (fields.photo_url !== undefined) await removeOld(admin, member.photo_url);
  refresh();
  return { ok: true };
}

/** Escudo e cor de destaque da pelada: só o organizador. */
export async function saveGroupLook(_prev: CardFormState, fd: FormData): Promise<CardFormState> {
  const groupId = str(fd, "group_id");
  const { group, isOrganizer, readOnly } = await getGroupContext(groupId);
  if (!isOrganizer) return { error: "Só o organizador muda o escudo e a cor." };
  if (readOnly) return { error: "A assinatura da pelada está vencida." };
  const admin = createAdminClient();
  if (!admin) return { error: "Função indisponível no momento." };

  const fields: { accent_color: string; crest_url?: string | null } = { accent_color: accentOf(str(fd, "accent_color")) };
  const crest = imageOf(fd, "crest");
  if (crest) {
    const url = await upload(admin, "escudos", group.id, crest);
    if (typeof url !== "string") return url;
    fields.crest_url = url;
  } else if (str(fd, "remove_crest") === "1") {
    fields.crest_url = null;
  }

  const { error } = await admin.from("groups").update(fields).eq("id", group.id);
  if (error) {
    if (typeof fields.crest_url === "string") await removeOld(admin, fields.crest_url);
    return { error: "Não deu para salvar. A atualização do banco (card do jogador) já foi rodada?" };
  }
  if (fields.crest_url !== undefined) await removeOld(admin, group.crest_url);
  refresh();
  return { ok: true };
}
