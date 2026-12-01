"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

const KEY = "aniversario-dispensado";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true;
  }
}

/** Convite discreto para colocar o aniversário no Perfil; some quando a pessoa dispensa. */
export function BirthdayPrompt({ groupId }: { groupId: string }) {
  const dismissed = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => true,
  );
  if (dismissed) return null;
  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl bg-surface p-3 text-sm shadow-sm ring-1 ring-black/5">
      <Link href={`/perfil?next=${encodeURIComponent(`/g/${groupId}`)}#aniversario`} className="flex-1">
        🎂 Quando é o seu aniversário? <span className="font-semibold text-pitch-700">Coloque no perfil ›</span>
      </Link>
      <button
        type="button"
        className="px-2 text-neutral-400 hover:text-neutral-600"
        aria-label="Agora não"
        title="Agora não"
        onClick={() => {
          try {
            localStorage.setItem(KEY, "1");
          } catch {}
          listeners.forEach((cb) => cb());
        }}
      >
        ✕
      </button>
    </div>
  );
}
