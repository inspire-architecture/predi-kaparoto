export default async function VerifyPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { token = "" } = await searchParams;
  return (
    <div className="mx-auto max-w-md">
      <form method="post" action="/api/auth/verify" className="card space-y-5 p-8 text-center">
        <p className="eyebrow">Вход</p>
        <h1 className="display text-3xl">Почти си вътре.</h1>
        <p className="text-sm text-ink-soft">Потвърди входа от това устройство. Линкът важи 15 минути и само веднъж.</p>
        <input type="hidden" name="token" value={token} />
        <button className="btn-primary w-full">Влез ↗</button>
      </form>
    </div>
  );
}
