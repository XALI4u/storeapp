import { useTranslations } from "@workspace/i18n"
import { CAPABILITIES } from "@workspace/auth/access"
import { Skeleton } from "@workspace/ui/components/skeleton"

function FieldSkeleton() {
  return (
    <div className="grid gap-2">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-9 w-full" />
    </div>
  )
}

function RecordSkeleton() {
  return (
    <div className="grid gap-3 rounded-lg border p-4">
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-9 w-full" />
    </div>
  )
}

export function IdentitySkeleton({
  variant,
}: {
  variant: "users" | "user" | "keys" | "account"
}) {
  const t = useTranslations("Identity")
  return (
    <div role="status" aria-label={t("loading")} aria-busy="true">
      <div
        aria-hidden="true"
        className="grid gap-6 motion-reduce:[&_[data-slot=skeleton]]:animate-none"
      >
        {variant === "account" ? (
          <div className="grid max-w-md gap-5">
            <Skeleton className="h-4 w-3/4" />
            <FieldSkeleton />
            <FieldSkeleton />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : variant === "user" ? (
          <>
            <div className="flex items-center gap-2">
              <Skeleton className="size-10" />
              <Skeleton className="h-7 w-40" />
            </div>
            <div className="grid gap-2">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-9 w-24" />
            <div className="grid gap-3">
              <Skeleton className="h-6 w-32" />
              {Object.values(CAPABILITIES).map((capability) => (
                <div key={capability} className="flex items-center gap-2">
                  <Skeleton className="size-4" />
                  <Skeleton className="h-4 w-40" />
                </div>
              ))}
              <Skeleton className="h-9 w-32" />
            </div>
            <Skeleton className="h-6 w-32" />
            <RecordSkeleton />
          </>
        ) : (
          <>
            {variant === "users" ? (
              <div className="flex flex-wrap items-end gap-3">
                <FieldSkeleton />
                <Skeleton className="h-9 w-20" />
              </div>
            ) : (
              <div className="grid gap-3">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-9 w-32" />
              </div>
            )}
            <Skeleton className="h-4 w-24" />
            {variant === "users" ? (
              <div className="divide-y rounded-xl border bg-card">
                {[0, 1].map((row) => (
                  <div
                    key={row}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="grid gap-1">
                      <Skeleton className="h-5 w-24" />
                      <Skeleton className="h-4 w-32" />
                    </div>
                    <Skeleton className="h-5 w-12" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid gap-6">
                <RecordSkeleton />
                <RecordSkeleton />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
