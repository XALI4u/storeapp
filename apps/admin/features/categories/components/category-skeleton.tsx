import { useTranslations } from "@workspace/i18n"
import { Skeleton } from "@workspace/ui/components/skeleton"

export function CategorySkeleton() {
  const t = useTranslations("Categories")
  return (
    <div
      role="status"
      aria-label={t("loading")}
      aria-busy="true"
      className="grid gap-4 motion-reduce:[&_[data-slot=skeleton]]:animate-none"
    >
      <div aria-hidden="true" className="grid gap-4">
        <Skeleton className="h-10 w-48" />
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="grid gap-3 rounded-xl border p-5">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-8 w-24" />
          </div>
        ))}
      </div>
    </div>
  )
}
