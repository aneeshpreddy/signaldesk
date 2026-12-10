// Skeleton shown while the front page streams in (client navigations between sections).
export default function Loading() {
  return (
    <main className="mx-auto max-w-[1240px] px-4 min-h-[110svh]" aria-busy="true" aria-label="Loading stories">
      <div className="border-b border-line py-3 flex gap-2">
        {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-8 w-24 rounded-full" />)}
      </div>
      <div className="pt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-7">
        <div className="skeleton w-full" style={{ aspectRatio: "3/2" }} />
        <div className="space-y-3">
          <div className="skeleton h-3 w-28" />
          <div className="skeleton h-10 w-full" />
          <div className="skeleton h-10 w-4/5" />
          <div className="skeleton h-4 w-full mt-4" />
          <div className="skeleton h-4 w-11/12" />
          <div className="skeleton h-4 w-3/4" />
        </div>
      </div>
      <div className="mt-10 grid md:grid-cols-2 gap-8">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-2 py-4 border-b border-line">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton h-6 w-full" />
            <div className="skeleton h-4 w-5/6" />
          </div>
        ))}
      </div>
      <span className="sr-only" role="status">Loading stories…</span>
    </main>
  );
}
