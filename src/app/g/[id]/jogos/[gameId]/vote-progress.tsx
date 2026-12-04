import { progressLabel } from "@/lib/votes";

/** "8 de 14 já votaram", com uma barrinha. Ninguém fica sabendo quem votou. */
export function VoteProgress({
  done,
  total,
  open,
  verb,
}: {
  done: number;
  total: number;
  open: boolean;
  verb: "votaram" | "deram notas";
}) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="space-y-1">
      <div
        className="h-2 overflow-hidden rounded-full bg-neutral-100"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Math.min(done, total)}
      >
        <div className="h-full rounded-full bg-pitch-600" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-sm font-medium text-neutral-700">{progressLabel(done, total, open, verb)}</p>
    </div>
  );
}
