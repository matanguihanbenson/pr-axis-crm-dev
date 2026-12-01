export default function AdminLoading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-6 w-48 rounded bg-raised" />
      <div className="h-20 rounded-card border border-hairline bg-surface" />
      <div className="h-64 rounded-card border border-hairline bg-surface" />
    </div>
  );
}
