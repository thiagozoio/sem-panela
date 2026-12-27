"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

/**
 * Compartilha a imagem do card (PNG gerado no servidor). No celular abre a folha de
 * compartilhar (WhatsApp, Instagram...); onde não dá, baixa a imagem.
 */
export function ShareCard({ src, fileName, text }: { src: string; fileName: string; text: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function share() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error("imagem");
      const blob = await res.blob();
      const file = new File([blob], fileName, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text });
        } catch (e) {
          if ((e as Error).name !== "AbortError") throw e;
        }
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch {
      setError("Não deu para gerar a imagem. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-1">
      <Button type="button" onClick={share} disabled={busy} className="w-full">
        {busy ? "Gerando imagem…" : "📲 Compartilhar card"}
      </Button>
      {error && <p className="text-center text-xs text-red-700">{error}</p>}
    </div>
  );
}
