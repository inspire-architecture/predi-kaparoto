/**
 * Guard for the automated form: we never ask for or keep ЕГН, ID-card data
 * or full notary deeds here. Detection is conservative and explains why.
 */
export function findForbiddenPersonalData(text: string): string | null {
  const t = text.normalize("NFKC");
  // ЕГН: 10 digits with a valid checksum
  for (const m of t.matchAll(/(?<!\d)(\d{10})(?!\d)/g)) {
    if (isValidEgn(m[1])) return "Изглежда, че текстът съдържа ЕГН. Моля, премахни го — не ни е нужно за проверката.";
  }
  if (/лична\s+карта\s*(№|номер|n)\s*\d/i.test(t) || /л\.\s*к\.\s*(№|номер)?\s*\d{6,}/i.test(t)) {
    return "Изглежда, че текстът съдържа номер на лична карта. Моля, премахни го.";
  }
  return null;
}

export function isValidEgn(egn: string): boolean {
  if (!/^\d{10}$/.test(egn)) return false;
  const w = [2, 4, 8, 5, 10, 9, 7, 3, 6];
  const sum = w.reduce((s, x, i) => s + x * Number(egn[i]), 0);
  const check = (sum % 11) % 10;
  if (check !== Number(egn[9])) return false;
  let month = Number(egn.slice(2, 4));
  if (month > 40) month -= 40; else if (month > 20) month -= 20;
  const day = Number(egn.slice(4, 6));
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

/** Bulgarian cadastral identifier, e.g. 68134.903.1001.1.12 (СОИ). */
export function normalizeCadastralId(input: string): string | null {
  const s = input.trim().replace(/\s+/g, "");
  if (!s) return null;
  return /^\d{5}\.\d{1,5}\.\d{1,5}(\.\d{1,3}(\.\d{1,4})?)?$/.test(s) ? s : null;
}

/** Filenames like "ЕГН_8001011234_нотариален_акт.pdf" are refused; the name itself is never logged. */
export function suspiciousFileName(name: string): boolean {
  return /нотариал|notarial|лична[_\s-]?карта|id[_\s-]?card|егн|passport|паспорт/i.test(name);
}
