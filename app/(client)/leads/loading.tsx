export default function LeadsLoading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading leads">
      <div className="space-y-1">
        <div className="h-5 w-24 rounded bg-raised" />
        <div className="h-3 w-72 max-w-full rounded bg-raised" />
      </div>
      <div className="h-[4.75rem] rounded-card border border-hairline bg-surface" />
      <div className="flex gap-2">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="h-7 w-20 rounded bg-raised" />
        ))}
      </div>
      <div className="overflow-hidden rounded-card border border-hairline">
        {Array.from({ length: 8 }).map((_, index) => (
          <div
            key={index}
            className="flex items-center gap-4 border-b border-hairline px-4 py-3 last:border-b-0"
          >
            <div className="h-3 flex-1 rounded bg-raised" />
            <div className="h-3 w-20 rounded bg-raised" />
            <div className="h-3 w-24 rounded bg-raised" />
          </div>
        ))}
      </div>
    </div>
  );
}
