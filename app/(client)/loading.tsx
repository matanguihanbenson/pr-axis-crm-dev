export default function ClientLoading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-6 w-48 rounded bg-raised" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-20 rounded-card border border-hairline bg-surface" />
        ))}
      </div>
      <div className="h-64 rounded-card border border-hairline bg-surface" />
    </div>
  );
}
