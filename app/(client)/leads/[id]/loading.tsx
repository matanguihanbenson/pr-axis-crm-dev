export default function LeadLoading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading lead">
      <div className="flex items-center gap-2">
        <div className="h-7 w-16 rounded bg-raised" />
        <div className="h-4 w-40 rounded bg-raised" />
      </div>
      <div className="flex gap-2 border-b border-hairline pb-2">
        <div className="h-6 w-24 rounded bg-raised" />
        <div className="h-6 w-20 rounded bg-raised" />
        <div className="h-6 w-20 rounded bg-raised" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="space-y-3 rounded-card border border-hairline p-5">
            <div className="h-4 w-24 rounded bg-raised" />
            <div className="h-3 w-full rounded bg-raised" />
            <div className="h-3 w-2/3 rounded bg-raised" />
            <div className="h-3 w-1/2 rounded bg-raised" />
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-card border border-hairline p-5">
        <div className="h-4 w-20 rounded bg-raised" />
        <div className="h-24 w-full rounded bg-raised" />
      </div>
    </div>
  );
}
