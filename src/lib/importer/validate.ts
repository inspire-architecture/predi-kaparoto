import { z } from "zod";
import { DISTRICTS } from "../search";
import { normalizeCadastralId } from "../pii";

const optNum = (min: number, max: number, int = false) =>
  z.string().transform((s, ctx) => {
    if (s === "") return null;
    const n = Number(s.replace(",", "."));
    if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
      ctx.addIssue({ code: "custom", message: `трябва да е ${int ? "цяло " : ""}число между ${min} и ${max}` });
      return z.NEVER;
    }
    return n;
  });

const enumOr = <T extends string>(vals: readonly T[], dflt: T) =>
  z.string().transform((s, ctx) => {
    if (s === "") return dflt;
    if (!(vals as readonly string[]).includes(s)) {
      ctx.addIssue({ code: "custom", message: `допустими стойности: ${vals.join(", ")}` });
      return z.NEVER;
    }
    return s as T;
  });

export const ImportRowSchema = z.object({
  external_id: z.string().min(1, "задължително").max(64).regex(/^[\w.-]+$/, "само букви, цифри, ., _ и -"),
  url: z.string().url("невалиден линк").refine((u) => u.startsWith("https://"), "линкът трябва да е https"),
  price_eur: z.string().transform((s, ctx) => {
    const n = Number(s.replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(n) || n < 10000 || n > 5_000_000) {
      ctx.addIssue({ code: "custom", message: "цена в евро между 10 000 и 5 000 000" });
      return z.NEVER;
    }
    return Math.round(n);
  }),
  status: enumOr(["active", "removed"] as const, "active"),
  district: z.string().refine((d) => DISTRICTS.includes(d), `непознат квартал (допустими: ${DISTRICTS.join(", ")})`),
  title: z.string().max(160).default(""),
  area_net: optNum(10, 1000),
  area_gross: optNum(10, 1500),
  bedrooms: optNum(0, 10, true),
  bedrooms_basis: enumOr(["plan", "listing_text", "unknown"] as const, "unknown"),
  floor: optNum(-2, 60, true),
  total_floors: optNum(1, 60, true),
  construction: enumOr(["тухла", "панел", "ЕПК", "пълзящ кофраж", "неизвестно"] as const, "неизвестно"),
  condition: enumOr(["завършен", "акт 14", "акт 15", "акт 16", "за ремонт", "обзаведен", "неизвестно"] as const, "неизвестно"),
  year_built: optNum(1850, 2035, true),
  cadastral_id: z.string().transform((s, ctx) => {
    if (s === "") return null;
    const c = normalizeCadastralId(s);
    if (!c) { ctx.addIssue({ code: "custom", message: "формат като 68134.903.1001.1.12" }); return z.NEVER; }
    return c;
  }),
  metro_station: z.string().max(60).default(""),
  metro_distance_m: optNum(0, 20000, true),
  has_plan: enumOr(["yes", "no"] as const, "no"),
});

export type ImportRow = z.infer<typeof ImportRowSchema>;

export const KNOWN_FIELDS = Object.keys(ImportRowSchema.shape);
