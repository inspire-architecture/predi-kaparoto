/**
 * npm run check:config            — reads .env.local if present, prints what is set and what is missing.
 * npm run check:config -- --prod  — the same, judged as a production deployment (exit code 1 when sales would be blocked).
 * Prints names and states only, never a value.
 */
import fs from "node:fs";
import { checkConfig, salesBlockers } from "../src/lib/configCheck";

for (const f of [".env.local", ".env"]) if (fs.existsSync(f)) process.loadEnvFile(f);
const prod = process.argv.includes("--prod");
const env = { ...process.env, ...(prod ? { NODE_ENV: "production" } : {}) } as NodeJS.ProcessEnv;
const mark = { critical: "КРИТИЧНО", recommended: "препоръчано", optional: "по избор" } as const;
for (const i of checkConfig(env)) console.log(`${i.ok ? "✓" : "✗"} [${mark[i.level]}] ${i.key} — ${i.note}`);
const blockers = salesBlockers(env);
if (!prod && !env.STRIPE_SECRET_KEY) console.log("\nЛокален mock режим: без Stripe ключ плащането се симулира и нищо реално не се продава.");
else console.log(blockers.length
  ? `\nПродажбите ${prod ? "в продукция " : ""}са БЛОКИРАНИ. Липсва: ${blockers.join(", ")}`
  : `\nНищо не блокира продажба${prod ? " в продукция" : " в локален тестов режим"}.`);
process.exit(prod && blockers.length ? 1 : 0);
