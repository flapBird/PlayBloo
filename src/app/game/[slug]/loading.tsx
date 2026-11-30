export default function GameLoading() {
  return (
    <div className="container mx-auto grid grid-cols-1 items-start gap-8 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-3 px-2 sm:px-8 lg:col-start-1 lg:row-start-1">
        <div>
          <div className="min-h-[500px] w-full bg-muted animate-pulse md:min-h-[600px]" />
          <div className="flex items-center justify-between gap-3 rounded-b-xl border border-t-0 bg-card p-3">
            <div className="h-7 w-56 max-w-full bg-muted rounded animate-pulse" />
            <div className="h-9 w-9 shrink-0 bg-muted rounded animate-pulse" />
          </div>
        </div>
        <div className="h-4 w-72 max-w-full bg-muted rounded animate-pulse" />
        <div className="h-40 rounded-xl bg-muted animate-pulse" />
      </div>
      <div className="min-w-0 space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <div className="h-64 rounded-xl bg-muted animate-pulse" />
      </div>
      <div className="min-w-0 space-y-8 px-2 sm:px-8 lg:col-start-1 lg:row-start-2">
        <div className="h-6 w-40 bg-muted rounded animate-pulse" />
        <div className="space-y-3">
          <div className="h-4 w-full bg-muted rounded animate-pulse" />
          <div className="h-4 w-5/6 bg-muted rounded animate-pulse" />
          <div className="h-4 w-4/6 bg-muted rounded animate-pulse" />
        </div>
      </div>
    </div>
  );
}
