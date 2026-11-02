import { useTranslations } from "@workspace/i18n"
import { MetricCard } from "./metric-card"
import { Button } from "@workspace/ui/components/button"
import { HugeiconsIcon } from "@hugeicons/react"
import { FilterHorizontalIcon } from "@hugeicons/core-free-icons"
import { dashboardMetrics } from "../metrics"

export function Overview() {
  const t = useTranslations("Dashboard")
  return (
    <section aria-labelledby="overview-title" className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="overview-title" className="text-xl font-semibold">
            {t("title")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("description")}
          </p>
        </div>
        <Button type="button">
          <HugeiconsIcon icon={FilterHorizontalIcon} />
          {t("filter")}
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {dashboardMetrics.map(({ key: metric }) => (
          <MetricCard
            key={metric}
            id={metric}
            title={t(`metrics.${metric}.title`)}
            description={t(`metrics.${metric}.description`)}
            value={null}
            emptyValue={t("emptyValue")}
            unavailableLabel={t("unavailable")}
          />
        ))}
      </div>
    </section>
  )
}
