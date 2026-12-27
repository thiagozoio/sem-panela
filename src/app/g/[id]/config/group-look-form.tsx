"use client";

/* eslint-disable @next/next/no-img-element -- prévia local do escudo */
import { useActionState, useState } from "react";
import { ErrorText } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import { Crest } from "@/components/player-card";
import { ACCENT_COLORS, accentOf } from "@/lib/player-card";
import { shrinkInput } from "@/lib/resize-image";
import type { Group } from "@/lib/types";
import { saveGroupLook } from "../card/actions";

/** Escudo e cor de destaque da pelada, usados no card do jogador. */
export function GroupLookForm({ group, disabled }: { group: Group; disabled: boolean }) {
  const [state, action] = useActionState(saveGroupLook, {});
  const [color, setColor] = useState(accentOf(group.accent_color));
  const [preview, setPreview] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);
  const crest = remove ? null : (preview ?? group.crest_url ?? null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="group_id" value={group.id} />
      <input type="hidden" name="accent_color" value={color} />
      <input type="hidden" name="remove_crest" value={remove ? "1" : "0"} />
      <fieldset disabled={disabled} className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="grid h-24 w-24 shrink-0 place-items-center rounded-2xl bg-[#0b0b0d] p-2">
            {crest ? <img src={crest} alt="Escudo" className="h-full w-full object-contain" /> : <Crest url={null} name={group.name} accent={color} className="h-20 w-[70px]" />}
          </div>
          <div className="space-y-2 text-sm">
            <label className="inline-block cursor-pointer rounded-xl bg-pitch-700 px-3 py-2 font-semibold text-white">
              {crest ? "Trocar escudo" : "Mandar escudo"}
              <input
                type="file"
                name="crest"
                accept="image/png,image/jpeg"
                className="sr-only"
                onChange={async (e) => {
                  setRemove(false);
                  setPreview(await shrinkInput(e.currentTarget, 320, false));
                }}
              />
            </label>
            {crest && (
              <button type="button" className="block text-xs text-red-700 underline" onClick={() => { setRemove(true); setPreview(null); }}>
                Usar o escudo com as iniciais
              </button>
            )}
            <p className="text-xs text-neutral-500">PNG com fundo transparente fica melhor. Sem escudo, o app faz um com as iniciais.</p>
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">Cor de destaque</p>
          <div className="flex flex-wrap gap-2.5">
            {ACCENT_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                title={c.label}
                aria-label={c.label}
                aria-pressed={color === c.value}
                onClick={() => setColor(c.value)}
                className={`h-9 w-9 rounded-full ring-offset-2 ring-offset-surface ${color === c.value ? "ring-2 ring-neutral-900" : "ring-1 ring-black/10"}`}
                style={{ background: c.value }}
              />
            ))}
          </div>
        </div>
        <ErrorText>{state.error}</ErrorText>
        {state.ok && <p className="text-sm text-pitch-700">Escudo e cor salvos ✅</p>}
        <SubmitButton>Salvar escudo e cor</SubmitButton>
      </fieldset>
    </form>
  );
}
