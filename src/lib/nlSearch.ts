import { CONDITIONS, DISTRICTS } from "./search";

/**
 * Turns a sentence like "тристаен в Лозенец до 250 000 евро, две спални"
 * into the search filters we actually have. Deterministic and local: the
 * text is treated as data, never sent anywhere. Wishes we cannot filter on
 * yet are listed back to the buyer, not silently dropped.
 */
export interface ParsedQuery {
  params: Record<string, string | string[]>;
  understood: string[];
  notYet: string[];
}

const ROOMS: Record<string, number> = { "едностаен": 0, "двустаен": 1, "тристаен": 2, "четиристаен": 3, "многостаен": 3, "мезонет": 2 };
const WORD_NUM: Record<string, number> = { "една": 1, "един": 1, "две": 2, "два": 2, "три": 3, "четири": 4 };

/** Things people ask for that are not filters yet — shown honestly as "не филтрираме още". */
const NOT_YET: [RegExp, string][] = [
  [/южн|изток|запад|север|изложени/i, "изложение"],
  [/гараж/i, "гараж"],
  [/паркомяст|паркинг/i, "паркомясто"],
  [/парк(?![а-яё])|парка(?![а-яё])|градин/i, "парк наблизо"],
  [/асансьор/i, "асансьор"],
  [/тераса|балкон/i, "тераса"],
  [/обедин|отворен|кухня.*дневн|дневн.*кухня/i, "обединяване на кухня и дневна"],
  [/училищ|детска градина|ясла/i, "училище или детска градина наблизо"],
  [/отоплен|тец|газ/i, "отопление"],
  [/тих|шум/i, "тишина"],
];

function parseMoney(t: string): number | null {
  // "до 250 000 евро", "до 250000€", "до 250 хил", "до 250к"
  const m = t.match(/(?:до|максимум|макс\.?|под|не повече от)\s*([\d\s.,]+)\s*(хил(?:\.|яди)?|к\b|k\b)?\s*(?:евро|eur|€)?/i);
  if (!m) return null;
  let n = Number(m[1].replace(/[\s.]/g, "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (m[2] || n < 2000) n *= 1000;
  return n >= 10000 && n <= 10_000_000 ? Math.round(n) : null;
}

export function parseNaturalQuery(text: string): ParsedQuery {
  const t = text.normalize("NFKC").toLowerCase().slice(0, 500);
  const params: Record<string, string | string[]> = {};
  const understood: string[] = [];

  const budget = parseMoney(t);
  if (budget) { params.budget = String(budget); understood.push(`бюджет до ${budget.toLocaleString("bg-BG")} €`); }

  let bedrooms: number | null = null;
  const sp = t.match(/(\d|една|един|две|два|три|четири)\s+(?:отделни\s+)?спалн/);
  if (sp) bedrooms = /\d/.test(sp[1]) ? Number(sp[1]) : WORD_NUM[sp[1]];
  if (bedrooms === null) for (const [w, n] of Object.entries(ROOMS)) if (t.includes(w)) { bedrooms = n; break; }
  if (bedrooms !== null && bedrooms > 0) { params.bedrooms = String(bedrooms); understood.push(`поне ${bedrooms} ${bedrooms === 1 ? "спалня" : "спални"}`); }

  const area = t.match(/(?:над|поне|от|минимум)\s*(\d{2,3})\s*(?:кв|m2|м2|m²|м²|квадрат)/);
  if (area) { params.area = area[1]; understood.push(`поне ${area[1]} m² използваема площ`); }

  const ds = DISTRICTS.filter((d) => t.includes(d.toLowerCase()));
  if (ds.length) { params.district = ds; understood.push(`квартал: ${ds.join(", ")}`); }

  const conds = CONDITIONS.filter((c) => t.includes(c.toLowerCase()));
  if (/ново строителство|нова сграда|ново\b/.test(t) && !conds.length) conds.push("акт 16", "завършен");
  if (conds.length) { params.condition = conds; understood.push(`състояние: ${conds.join(", ")}`); }

  const metro = t.match(/(\d{3,4})\s*(?:м|метра)\s*(?:до|от)\s*метро/);
  if (metro) { params.metro = metro[1]; understood.push(`до ${metro[1]} м от метро`); }
  else if (/метро/.test(t)) { params.metro = "800"; understood.push("до 800 м от метро (приблизително „близо до метро“)"); }

  const notYet = [...new Set(NOT_YET.filter(([re]) => re.test(t)).map(([, l]) => l))];
  return { params, understood, notYet };
}
