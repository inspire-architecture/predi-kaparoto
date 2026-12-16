import { CATALOG } from "./catalog";

/**
 * One place that knows what must be configured. Used by `npm run check:config`,
 * the admin page and the checkout guard. It reports names and states only —
 * never a value, so nothing secret can end up in a log or on a page.
 */
export interface ConfigItem { key: string; level: "critical" | "recommended" | "optional"; ok: boolean; note: string }

const has = (k: string) => !!process.env[k]?.trim();

export function checkConfig(env: NodeJS.ProcessEnv = process.env): ConfigItem[] {
  const h = (k: string) => !!env[k]?.trim();
  const stripeKey = env.STRIPE_SECRET_KEY ?? "";
  const appUrl = env.APP_URL ?? "";
  const items: ConfigItem[] = [
    { key: "APP_URL", level: "critical", ok: /^https:\/\//.test(appUrl) && !/localhost|127\.0\.0\.1/.test(appUrl), note: "Публичен https адрес; ползва се за връщане от Stripe и за линковете в имейлите." },
    { key: "SESSION_SECRET", level: "critical", ok: (env.SESSION_SECRET ?? "").length >= 32, note: "Поне 32 знака; подписва бисквитката на сесията." },
    { key: "SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY", level: "critical", ok: h("SUPABASE_URL") && (h("SUPABASE_SERVICE_ROLE_KEY") || h("SUPABASE_SECRET_KEY")), note: "Постоянна база и частно хранилище. Без тях данните са в локален файл." },
    { key: "STRIPE_SECRET_KEY", level: "critical", ok: /^(sk|rk)_test_/.test(stripeKey), note: "Само тестов ключ (sk_test_…). Live ключ спира приложението." },
    { key: "STRIPE_WEBHOOK_SECRET", level: "critical", ok: /^whsec_/.test(env.STRIPE_WEBHOOK_SECRET ?? ""), note: "Signing secret на webhook-а; без него плащане не се потвърждава." },
    ...Object.values(CATALOG).map((d) => ({ key: d.stripePriceEnv, level: "recommended" as const, ok: /^price_/.test(env[d.stripePriceEnv] ?? ""), note: `Тестова еднократна цена ${d.priceCents} евроцента. Без нея сумата се подава директно.` })),
    { key: "WORKER_SECRET", level: "critical", ok: (env.WORKER_SECRET ?? env.CRON_SECRET ?? "").length >= 24, note: "Пази /api/worker/run. Във Vercel задай същата стойност и като CRON_SECRET." },
    { key: "AI_API_KEY", level: "critical", ok: h("AI_API_KEY") || h("ANTHROPIC_API_KEY"), note: "Ключ за AI доставчика. Без него анализът е по правила и е означен като примерен." },
    { key: "AI_MODEL", level: "optional", ok: h("AI_MODEL") || h("ANTHROPIC_MODEL"), note: "Модел; има стойност по подразбиране." },
    { key: "RESEND_API_KEY + EMAIL_FROM", level: "critical", ok: h("RESEND_API_KEY") && h("EMAIL_FROM"), note: "Служебна поща за вход и известие за готов доклад." },
    { key: "ADMIN_TOKEN", level: "critical", ok: (env.ADMIN_TOKEN ?? "").length >= 16, note: "Достъп до /admin." },
    { key: "GHL_TOKEN + GHL_LOCATION_ID", level: "recommended", ok: h("GHL_TOKEN") && h("GHL_LOCATION_ID"), note: "GoHighLevel sub-account. Без тях CRM събитията остават в опашката като изключени." },
    { key: "GHL_FIELD_MAP", level: "recommended", ok: (() => { try { const m = JSON.parse(env.GHL_FIELD_MAP || "{}"); return ["external_user_id", "source", "registered_at", "email_opt_in", "sms_opt_in", "last_stage", "last_package", "last_order_id"].every((k) => typeof m[k] === "string" && m[k]); } catch { return false; } })(), note: "JSON: име на поле → id на custom field в GHL." },
    { key: "GHL_WEBHOOK_SECRET", level: "optional", ok: h("GHL_WEBHOOK_SECRET"), note: "Проверка на входящи събития от GHL (отписване). Без него разчитаме на периодичната сверка." },
    { key: "GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET", level: "optional", ok: h("GOOGLE_CLIENT_ID") && h("GOOGLE_CLIENT_SECRET"), note: "Вход с Google. Без тях бутонът не се показва." },
    { key: "PREMIUM_AVAILABLE", level: "optional", ok: env.PREMIUM_AVAILABLE === "1", note: "1 = има осигурен архитект и Premium се продава." },
    { key: "AI_PRICE_INPUT_EUR_PER_MTOK + AI_PRICE_OUTPUT_EUR_PER_MTOK", level: "optional", ok: h("AI_PRICE_INPUT_EUR_PER_MTOK") && h("AI_PRICE_OUTPUT_EUR_PER_MTOK"), note: "За разход за AI в админ панела. Без тях разходът е „неизвестен“." },
  ];
  return items;
}

/**
 * Reasons a real (Stripe) sale must be refused right now. Outside a production
 * build only Stripe's own pair is required, so local test mode stays usable.
 */
export function salesBlockers(env: NodeJS.ProcessEnv = process.env): string[] {
  const items = checkConfig(env);
  const need = env.NODE_ENV === "production"
    ? items.filter((i) => i.level === "critical")
    : items.filter((i) => i.key === "STRIPE_SECRET_KEY" || i.key === "STRIPE_WEBHOOK_SECRET");
  return need.filter((i) => !i.ok).map((i) => i.key);
}
export const _has = has;
