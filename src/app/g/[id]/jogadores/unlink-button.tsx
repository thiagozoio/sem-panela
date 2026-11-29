"use client";

import { useActionState, useState } from "react";
import { Button, ErrorText } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import { unlinkAccount } from "../actions";

/** Solta o login do cadastro do jogador (ex.: o link pessoal foi aberto na conta errada). */
export function UnlinkButton({ memberId, memberName }: { memberId: string; memberName: string }) {
  const [state, action] = useActionState(unlinkAccount, {});
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <div className="space-y-2">
        <Button variant="ghost" type="button" onClick={() => setAsking(true)}>
          Desligar conta
        </Button>
        <p className="text-xs text-neutral-500">
          Para quando entrou a pessoa errada nesse nome. Solta o login; o histórico continua com o jogador.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="member_id" value={memberId} />
      <p className="text-sm">
        Desligar a conta de <b>{memberName}</b>? Quem está entrando com ela sai desta pelada. Presenças, pagamentos, gols,
        notas e pontos continuam com o jogador. Depois mande um acesso novo pelo WhatsApp ou peça para ele entrar pelo
        convite e escolher o nome.
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="danger" pendingText="Desligando…">
          Sim, desligar
        </SubmitButton>
        <Button variant="ghost" type="button" onClick={() => setAsking(false)}>
          Cancelar
        </Button>
      </div>
      <ErrorText>{state.error}</ErrorText>
    </form>
  );
}
