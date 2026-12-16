import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { config } from "../config";
import type { BuyerNeeds, Property, StoredFile } from "../types";
import { AiReport, type AiReportT, type SourceEntry } from "../report/schema";

/**
 * The only door to a paid AI provider. Two rules are enforced here, not left
 * to callers: (1) a call is possible only inside a worker job that has checked
 * the payment, (2) every call is counted, so tests can prove "0 paid calls".
 */
export interface AiInput { property: Property; needs: BuyerNeeds; catalog: SourceEntry[]; files: StoredFile[]; maxOutputTokens: number }
export interface AiResult { report: AiReportT; model: string; usage: { inputTokens: number; outputTokens: number } | null }
export interface AiProvider { name: string; analyze(i: AiInput): Promise<AiResult> }

const paidWork = new AsyncLocalStorage<{ orderId: string }>();
/** Entered by the worker only after it re-checked the payment for this order. */
export function withPaidWork<T>(orderId: string, fn: () => Promise<T>): Promise<T> {
  return paidWork.run({ orderId }, fn);
}

const g = globalThis as unknown as { __pkAi?: { provider: AiProvider | null; calls: number } };
const state = (g.__pkAi ??= { provider: null, calls: 0 });

/** Tests and local mock mode can plug a provider in; production uses the configured one. */
export function setAiProvider(p: AiProvider | null) { state.provider = p; }
export function aiCallCount() { return state.calls; }
export function resetAiCallCount() { state.calls = 0; }

function configured(): AiProvider | null {
  if (state.provider) return state.provider;
  const ai = config.anthropic;
  if (!ai) return null;
  return {
    name: "anthropic",
    async analyze(i) {
      const { claudeAnalyze } = await import("../report/claude");
      return claudeAnalyze({ model: ai.model, apiKey: ai.key, property: i.property, needs: i.needs, catalog: i.catalog, files: i.files, maxOutputTokens: i.maxOutputTokens });
    },
  };
}
export const aiAvailable = () => configured() !== null;
export const aiProviderName = () => configured()?.name ?? null;

export async function aiAnalyze(orderId: string, input: AiInput): Promise<AiResult> {
  const ctx = paidWork.getStore();
  if (!ctx || ctx.orderId !== orderId) throw new Error("ai_outside_paid_work");
  const p = configured();
  if (!p) throw new Error("ai_not_configured");
  state.calls++;
  const res = await p.analyze(input);
  const parsed = AiReport.safeParse(res.report); // structured output is validated before anything is built on it
  if (!parsed.success) throw new Error("ai_invalid_output");
  return { ...res, report: parsed.data };
}

/** Cost in euro cents from token usage, or null when prices are not configured (shown as "неизвестно"). */
export function aiCostCents(usage: { inputTokens: number; outputTokens: number } | null): number | null {
  const pin = Number(process.env.AI_PRICE_INPUT_EUR_PER_MTOK), pout = Number(process.env.AI_PRICE_OUTPUT_EUR_PER_MTOK);
  if (!usage || !Number.isFinite(pin) || !Number.isFinite(pout) || (pin === 0 && pout === 0)) return null;
  return Math.round(((usage.inputTokens * pin + usage.outputTokens * pout) / 1_000_000) * 100 * 100) / 100;
}
