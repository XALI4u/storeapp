import { useTranslations } from "@workspace/i18n"
import { FeatureSkeleton } from "@/components/feature-skeleton"
export function ItemSkeleton() {
  const t = useTranslations("Products")
  return <FeatureSkeleton label={t("loading")} />
}
