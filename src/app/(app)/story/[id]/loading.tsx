export default function Loading() {
  return (
    <main className="mx-auto max-w-[1240px] px-4 pt-8 min-h-[110svh]" aria-busy="true" aria-label="Loading story">
      <div className="max-w-[760px] space-y-3">
        <div className="skeleton h-3 w-32" />
        <div className="skeleton h-12 w-full" />
        <div className="skeleton h-12 w-2/3" />
        <div className="skeleton h-6 w-full mt-4" />
        <div className="skeleton w-full mt-6" style={{ aspectRatio: "16/9" }} />
        <div className="skeleton h-40 w-full mt-6" />
      </div>
      <span className="sr-only" role="status">Loading story…</span>
    </main>
  );
}
