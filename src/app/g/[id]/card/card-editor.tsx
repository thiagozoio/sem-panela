"use client";

/* eslint-disable @next/next/no-img-element -- prévia local da foto */
import { useActionState, useState } from "react";
import { ErrorText, Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import { shrinkInput } from "@/lib/resize-image";
import { saveCardInfo } from "./actions";

/** Foto e número da camisa do card (o próprio jogador ou o organizador). */
export function CardEditor({ groupId, memberId, number, photoUrl, self }: { groupId: string; memberId: string; number: number | null; photoUrl: string | null; self: boolean }) {
  const [state, action] = useActionState(saveCardInfo, {});
  const [preview, setPreview] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);
  const shown = remove ? null : (preview ?? photoUrl);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="group_id" value={groupId} />
      <input type="hidden" name="member_id" value={memberId} />
      <input type="hidden" name="remove_photo" value={remove ? "1" : "0"} />
      <div className="flex items-center gap-4">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-neutral-100 ring-2 ring-pitch-700">
          {shown ? <img src={shown} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center text-2xl">📷</span>}
        </div>
        <div className="space-y-2 text-sm">
          <label className="inline-block cursor-pointer rounded-xl bg-pitch-700 px-3 py-2 font-semibold text-white">
            {shown ? "Trocar foto" : "Escolher foto"}
            <input
              type="file"
              name="photo"
              accept="image/*"
              className="sr-only"
              onChange={async (e) => {
                setRemove(false);
                setPreview(await shrinkInput(e.currentTarget, 512, true));
              }}
            />
          </label>
          {shown && (
            <button type="button" className="block text-xs text-red-700 underline" onClick={() => { setRemove(true); setPreview(null); }}>
              Tirar a foto
            </button>
          )}
          <p className="text-xs text-neutral-500">{self ? "Uma foto de rosto, de preferência com a camisa da pelada." : "Foto de rosto do jogador."}</p>
        </div>
      </div>
      <Field label="Número da camisa" hint="De 0 a 99. Aparece do lado do nome no card.">
        <Input name="shirt_number" inputMode="numeric" pattern="\d{1,2}" maxLength={2} defaultValue={number ?? ""} placeholder="Ex.: 10" className="w-24" />
      </Field>
      <ErrorText>{state.error}</ErrorText>
      {state.ok && <p className="text-sm text-pitch-700">Card atualizado ✅</p>}
      <SubmitButton>Salvar</SubmitButton>
    </form>
  );
}
