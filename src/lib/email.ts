import "server-only";
import { config } from "./config";

export type SendResult = { sent: true } | { sent: false; demoLink: string };

/**
 * Sends the sign-in email through Resend when RESEND_API_KEY is set.
 * Without it, local/demo mode returns the link to show on screen (clearly labelled);
 * outside demo mode it refuses rather than silently doing nothing.
 */
export async function sendLoginEmail(to: string, path: string): Promise<SendResult> {
  const link = `${config.appUrl}${path}`;
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    // The local JSON store is the demo mode; with a real database an email provider is required.
    if (!config.supabase || process.env.ALLOW_DEMO_LOGIN_LINK === "1") {
      return { sent: false, demoLink: path }; // relative: works on whatever host serves the demo
    }
    throw new Error("email_not_configured");
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "Преди капарото <onboarding@resend.dev>",
      to: [to],
      subject: "Вход в „Преди капарото“",
      text: `Здравей,\n\nЕто линк за вход. Важи 15 минути и само веднъж:\n${link}\n\nАко не си поискал(а) вход, просто игнорирай този имейл.\n\n„Преди капарото“ — на твоя страна, дори да решиш да не купиш.`,
    }),
  });
  if (!res.ok) throw new Error(`email_send_failed_${res.status}`);
  return { sent: true };
}

/** Service notice only. It links to the protected profile and contains nothing about the property. */
export async function sendReportReadyEmail(to: string, orderId: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false; // no provider: the status is visible in the profile
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "content-type": "application/json", "Idempotency-Key": `report-ready-${orderId}` },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "Преди капарото <onboarding@resend.dev>", to: [to],
      subject: "Анализът ти е готов",
      text: `Здравей,\n\nАнализът ти е готов. Отвори го от профила си (нужен е вход):\n${config.appUrl}/orders/${orderId}\n\nТова е служебно съобщение, не оферта.`,
    }),
  });
  if (res.status === 429 || res.status >= 500) throw new Error(`email_send_failed_${res.status}`);
  return res.ok;
}
