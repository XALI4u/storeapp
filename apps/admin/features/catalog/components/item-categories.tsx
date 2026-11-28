"use client"
import { useState, useTransition } from "react"
import { useLocale, useTranslations } from "@workspace/i18n"
import type { ItemView } from "@workspace/commerce/catalog/items"
import { Cancel01Icon, ReloadIcon } from "@hugeicons/core-free-icons"
import { IconButton } from "@/components/icon-action"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@workspace/ui/components/card"
import { ParentPicker } from "@/features/categories/components/parent-picker"
import { linkItemCategory, readItemCategories } from "../actions"
export type ItemCategoryPage = Awaited<ReturnType<typeof readItemCategories>>

export function ItemCategories({
  initial,
  item,
  disabled,
  onRevision,
}: {
  initial: ItemCategoryPage
  item: ItemView
  disabled: boolean
  onRevision: (revision: number) => void
}) {
  const t = useTranslations("Products"),
    locale = useLocale()
  const [page, setPage] = useState(initial)
  const [selected, setSelected] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const load = (after: string | null = null) =>
    start(async () => {
      setPage(await readItemCategories(item.id, after))
    })
  const change = (id: string, linked: boolean) =>
    start(async () => {
      const result = await linkItemCategory(
        locale,
        item.id,
        id,
        item.revision,
        linked
      )
      setStatus(
        result.revalidationPending ? "revalidationPending" : result.status
      )
      if (result.revision) {
        onRevision(result.revision)
        setPage(await readItemCategories(item.id, null))
      }
    })
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("categories")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4" aria-busy={pending}>
          {!page.ok && (
            <div className="flex items-center justify-between gap-2">
              <p role="alert">{t("failed")}</p>
              <IconButton
                icon={ReloadIcon}
                label={t("loadCategories")}
                disabled={pending}
                onClick={() => load()}
              />
            </div>
          )}
          {page?.ok &&
            page.data.categories.map((category) => (
              <div
                key={category.id}
                className="flex items-center justify-between gap-3"
              >
                <span>
                  {category.translations[locale]?.name ?? t("untranslated")}
                </span>
                <IconButton
                  icon={Cancel01Icon}
                  label={t("unlink")}
                  disabled={disabled || pending}
                  onClick={() => change(category.id, false)}
                />
              </div>
            ))}
          {page?.ok && page.data.items.length === 0 && (
            <p>{t("noCategories")}</p>
          )}
          {page?.ok && page.data.next && (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => load(page.data.next)}
            >
              {t("next")}
            </Button>
          )}
          <ParentPicker
            labels={{
              title: t("categoryPickerTitle"),
              description: t("categoryPickerDescription"),
              choose: t("categoryPickerChoose"),
            }}
            value={selected}
            disabled={disabled || pending}
            onChange={setSelected}
          />
          <Button
            type="button"
            variant="outline"
            disabled={!selected || disabled || pending}
            onClick={() => selected && change(selected, true)}
          >
            {t("link")}
          </Button>
          {status && <p role="status">{t(status as "saved")}</p>}
        </div>
      </CardContent>
    </Card>
  )
}
