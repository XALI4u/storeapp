import type { OfferMode } from "@workspace/commerce/catalog/variants"
import { getTranslations } from "@workspace/i18n/server"
import { Badge } from "@workspace/ui/components/badge"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@workspace/ui/components/card"

export async function ItemModeOptions({ mode }: { mode: OfferMode }) {
  const t = await getTranslations("Products")
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {mode === "digital"
            ? t("digitalProduct")
            : t("physicalMode", { mode: t(mode) })}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="text-sm text-muted-foreground">{t(`modeHelp.${mode}`)}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
          <span>{t(`plannedOption.${mode}`)}</span>
          <Badge variant="outline">{t("planned")}</Badge>
        </div>
      </CardContent>
    </Card>
  )
}
