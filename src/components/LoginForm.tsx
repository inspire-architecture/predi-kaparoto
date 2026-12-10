"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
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
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, next }),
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
      {err && <p role="alert" className="text-sm text-amber">{err}</p>}
      <button className="btn-primary w-full py-3" disabled={busy}>{busy ? "Изпращаме…" : "Изпрати линк за вход ↗"}</button>
      <p className="hint">Без парола. Не искаме ЕГН, лична карта или телефон.</p>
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
