import Link from "next/link";
export default function NotFound() {
  return (
    <div className="card mx-auto max-w-md p-6 text-center">
      <h1 className="h-serif text-2xl">Не е намерено</h1>
      <p className="mt-2 text-sm text-ink-soft">Страницата не съществува или нямаш достъп до нея.</p>
      <Link href="/" className="btn-secondary mt-4">Към търсенето</Link>
    </div>
  );
}
