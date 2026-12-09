import { z } from "zod";

/** Shape the model must return. Sources are referenced by id from a catalog we build. */
export const AiFinding = z.object({
  claim: z.string().min(3).max(300).describe("Кратко твърдение"),
  observed: z.string().min(3).max(700).describe("Какво реално се вижда в посочения източник"),
  source_id: z.string().describe("id от каталога с източници, или NONE"),
  source_page: z.string().max(40).nullable().describe("страница/лист, ако е приложимо"),
  status: z.enum(["confirmed", "discrepancy", "not_verified"]),
  next_check: z.string().min(3).max(300),
});

export const AiReport = z.object({
  architecture: z.array(AiFinding).max(12),
  ownership: z.array(AiFinding).max(6),
  developer: z.array(AiFinding).max(6),
  scope_notes: z.array(z.string().max(300)).max(6),
  next_action: z.object({ title: z.string().min(5).max(120), why: z.string().min(5).max(400) }),
});
export type AiReportT = z.infer<typeof AiReport>;

export interface SourceEntry {
  id: string;
  kind: "listing" | "listing_plan" | "uploaded_plan" | "uploaded_photo" | "buyer" | "company_record";
  label: string;
  date: string; // YYYY-MM-DD
  text?: string; // textual content we hold (for numeric grounding)
}

export const STATUS_LABEL = {
  confirmed: "потвърдено от посочения източник",
  discrepancy: "разминаване",
  not_verified: "не е проверено",
} as const;
