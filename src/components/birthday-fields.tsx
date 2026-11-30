import { Select } from "./ui";
import { MONTHS, type Birthday } from "@/lib/birthday";

/** Dia e mês do aniversário (sem ano). Os dois vazios = não informar. */
export function BirthdayFields({ value, label = "Aniversário", hint }: { value: Birthday | null; label?: string; hint?: string }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium text-neutral-700">{label}</legend>
      <div className="grid grid-cols-[5.5rem_1fr] gap-2">
        <Select name="birth_day" defaultValue={value?.day ?? ""} aria-label="Dia do aniversário">
          <option value="">Dia</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i + 1} value={i + 1}>{i + 1}</option>
          ))}
        </Select>
        <Select name="birth_month" defaultValue={value?.month ?? ""} aria-label="Mês do aniversário">
          <option value="">Mês</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>{m}</option>
          ))}
        </Select>
      </div>
      {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
    </fieldset>
  );
}
