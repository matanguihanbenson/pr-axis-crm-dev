export default function ClientsLoading() {
  return (
    <div aria-busy="true" aria-label="Loading clients">
      <div className="mb-2 h-3 w-32 animate-pulse rounded bg-raised" />
      <div className="mb-6 h-6 w-28 animate-pulse rounded bg-raised" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-20 animate-pulse rounded-card border border-hairline bg-surface" />
        ))}
      </div>
      <div className="mb-4 h-10 w-full max-w-sm animate-pulse rounded-control bg-raised" />
      <div className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline">
        {[0, 1, 2, 3, 4].map((index) => (
          <div key={index} className="h-14 animate-pulse bg-surface/60" />
        ))}
      </div>
    </div>
  );
}
