export default function GuideLoading() {
  return (
    <div className="max-w-3xl animate-pulse space-y-3" aria-busy="true">
      <div className="h-3 w-56 rounded bg-raised" />
      <div className="h-5 w-2/3 rounded bg-raised" />
      <div className="h-3 w-32 rounded bg-raised" />
      <div className="space-y-2 pt-5">
        <div className="h-3 w-full rounded bg-raised" />
        <div className="h-3 w-11/12 rounded bg-raised" />
        <div className="h-3 w-4/5 rounded bg-raised" />
        <div className="h-3 w-full rounded bg-raised" />
        <div className="h-3 w-2/3 rounded bg-raised" />
      </div>
    </div>
  );
}
