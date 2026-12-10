export const metadata = { title: "Admin login — SignalDesk", robots: { index: false } };

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto max-w-sm px-4 pt-20">
      <h1 className="font-serif text-3xl font-semibold tracking-tight">Operator login</h1>
      <p className="mt-1 text-sm text-muted">Analytics and pipeline health for SignalDesk.</p>
      <form action="/api/admin/login" method="post" className="mt-6 space-y-3">
        <label className="block">
          <span className="text-sm">Password</span>
          <input
            type="password"
            name="password"
            autoFocus
            required
            className="mt-1 w-full bg-card border border-line rounded-lg px-3 py-2 outline-none focus:border-ink-2"
          />
        </label>
        {error && (
          <p className="text-sm text-bad">
            {error === "locked" ? "Too many failed attempts. Try again in 15 minutes." : "Wrong password."}
          </p>
        )}
        <button className="w-full px-3 py-2 rounded-lg bg-ink text-paper">Sign in</button>
      </form>
    </main>
  );
}
