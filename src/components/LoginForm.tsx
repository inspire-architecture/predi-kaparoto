"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function LoginForm({ next, google = false }: { next: string; google?: boolean }) {
  const [email, setEmail] = useState("");
  const [terms, setTerms] = useState(false);
  const [emailOptIn, setEmailOptIn] = useState(false);
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(false);
  const [demoLink, setDemoLink] = useState("");

  if (sent) {
    return (
      <div role="status" className="space-y-3">
        <p className="rounded-none bg-brand-soft p-4 text-sm text-brand-ink">
          Изпратихме линк за вход на <b>{email}</b>. Валиден е 15 минути и работи веднъж.
        </p>
        {demoLink && (
          <div className="rounded-none bg-amber-soft p-4 text-sm text-amber">
            <p className="font-medium">Демо режим: не е изпратен реален имейл.</p>
            <p className="mt-1">Тук няма настроена пощенска услуга, затова показваме линка директно.</p>
            <a className="btn-dark mt-3" href={demoLink} data-testid="demo-login-link">Отвори линка за вход ↗</a>
          </div>
        )}
        <button className="btn-ghost px-0 text-sm underline" onClick={() => { setSent(false); setDemoLink(""); }}>Друг имейл</button>
      </div>
    );
  }

  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr("");
      const res = await fetch("/api/auth/login", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, next, terms, emailOptIn, smsOptIn, phone }),
      });
      const data = await res.json().catch(() => ({}));
      setBusy(false);
      if (!res.ok) { setErr(data.error ?? "Грешка"); return; }
      setDemoLink(data.demoLink ?? "");
      setSent(true);
    }}>
      <div>
        <label className="label" htmlFor="login-email">Имейл</label>
        <input id="login-email" type="email" required autoComplete="email" className="field" value={email}
          onChange={(e) => setEmail(e.target.value)} placeholder="ime@primer.bg" />
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" required checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--color-brand)]" data-testid="terms" />
        <span>Приемам <a className="text-brand underline" href="/privacy" target="_blank">условията и информацията за обработка на данни</a>.</span>
      </label>
      <fieldset className="space-y-2 border-t border-line pt-3 text-sm text-ink-soft">
        <legend className="sr-only">Доброволни съгласия</legend>
        <p className="text-xs text-ink-faint">По желание. Можеш да ги смениш по всяко време от профила си.</p>
        <label className="flex items-start gap-3"><input type="checkbox" checked={emailOptIn} onChange={(e) => setEmailOptIn(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--color-brand)]" data-testid="opt-email" /><span>Искам да получавам оферти по имейл</span></label>
        <label className="flex items-start gap-3"><input type="checkbox" checked={smsOptIn} onChange={(e) => setSmsOptIn(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--color-brand)]" data-testid="opt-sms" /><span>Искам да получавам оферти по SMS</span></label>
        {smsOptIn && (
          <div><label className="label" htmlFor="login-phone">Телефон (нужен само за SMS)</label>
            <input id="login-phone" type="tel" required className="field" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+359…" /></div>
        )}
      </fieldset>
      {err && <p role="alert" className="text-sm text-amber">{err}</p>}
      <button className="btn-primary w-full py-3" disabled={busy}>{busy ? "Изпращаме…" : "Изпрати линк за вход ↗"}</button>
      {google && (
        <button type="button" className="btn-secondary w-full py-3" onClick={() => {
          if (!terms) { setErr("Приеми условията, за да продължиш."); return; }
          window.location.assign(`/api/auth/google/start?terms=1&email=${emailOptIn ? 1 : 0}&next=${encodeURIComponent(next)}`);
        }}>Вход с Google</button>
      )}
      <p className="hint">Без парола. Служебните съобщения за поръчката ти идват независимо от съгласията за оферти.</p>
    </form>
  );
}

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button className="btn-secondary" disabled={busy} onClick={async () => {
      setBusy(true);
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/");
      router.refresh();
    }}>{busy ? "Излизане…" : "Изход"}</button>
  );
}
