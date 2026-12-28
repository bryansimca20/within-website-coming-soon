import { Skeleton } from "@/components/ui/skeleton";

/** The early access page while Shopify sends the list: counts, the three steps and the preview. */
export default function AdminEarlyAccessLoading() {
  return (
    <main aria-busy className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-10 md:py-10">
      <span className="sr-only" role="status">Loading the early access email</span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-[106px] rounded-[var(--wi-radius-card)] bg-wi-paper shadow-[var(--wi-shadow-card)]" />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          {["h-[330px]", "h-[170px]", "h-[140px]"].map((height) => <Skeleton key={height} className={`${height} rounded-[var(--wi-radius-card)] bg-wi-paper shadow-[var(--wi-shadow-card)]`} />)}
        </div>
        <Skeleton className="h-[1000px] rounded-[var(--wi-radius-card)] bg-wi-paper shadow-[var(--wi-shadow-card)]" />
      </div>
    </main>
  );
}
