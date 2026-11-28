"use client"
import { useState, useTransition, type FormEvent } from "react"
import { Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@workspace/ui/components/alert-dialog"
import { DetailHeading } from "@/components/icon-action"
import { ItemContentFields, ItemCover, type ContentLocale } from "./item-fields"
import { useLocale, useTranslations } from "@workspace/i18n"
import {
  ITEM_STATUSES,
  type ItemView,
  type ItemInput,
} from "@workspace/commerce/catalog/items"

import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@workspace/ui/components/select"
import { useRouter } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import type { MediaLabels } from "@/features/media/messages"
import { saveItem, removeItem, type ItemActionState } from "../actions"
import { ItemCategories, type ItemCategoryPage } from "./item-categories"

const editValues = ({
  status,
  imageId,
  translations,
}: ItemInput): ItemInput => ({
  status,
  imageId,
  translations,
})
export function ItemForm({
  item,
  contentLocales,
  mediaLabels,
  canWrite,
  canPublish,
  canDelete,
  categories,
  modeOptions,
  variantWorkspace,
}: {
  item: ItemView
  contentLocales: readonly ContentLocale[]
  mediaLabels: MediaLabels
  canWrite: boolean
  canPublish: boolean
  canDelete: boolean
  variantWorkspace: React.ReactNode
  modeOptions: React.ReactNode
  categories: ItemCategoryPage | null
}) {
  const t = useTranslations("Products"),
    locale = useLocale(),
    router = useRouter()
  const [optionsRevision, setOptionsRevision] = useState(0)
  const [current, setCurrent] = useState(item)
  const [input, setInput] = useState<ItemInput>(() => editValues(item))
  const [result, setResult] = useState<ItemActionState>({ status: "idle" })
  const [confirmDelete, setConfirmDelete] = useState(false),
    [pending, startTransition] = useTransition()
  const readOnly =
    !canWrite || pending || (current.status !== "draft" && !canPublish)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (readOnly) return
    const blueprint = new FormData(event.currentTarget).get("blueprint")
    startTransition(async () => {
      const clean = {
        ...input,
        translations: Object.fromEntries(
          Object.entries(input.translations).filter(([, value]) =>
            Object.values(value).some((field) => field.trim())
          )
        ),
      }
      const next = await saveItem(
        locale,
        current.id,
        current.revision,
        clean,
        typeof blueprint === "string" ? JSON.parse(blueprint) : undefined
      )
      setResult(next)
      if (next.item) {
        setOptionsRevision((value) => value + 1)
        setCurrent(next.item)
        setInput(editValues(next.item))
        router.refresh()
      }
    })
  }
  return (
    <form onSubmit={submit} className="grid gap-6" aria-busy={pending}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DetailHeading
          href={routes.products}
          label={t("back")}
          locale={locale}
          title={
            current.translations[locale]?.name ??
            Object.values(current.translations)[0]?.name ??
            t("edit")
          }
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={readOnly}>
            {t(pending ? "saving" : "save")}
          </Button>
          {canDelete && (
            <AlertDialog
              open={confirmDelete}
              onOpenChange={(open) => {
                if (!pending) setConfirmDelete(open)
              }}
            >
              <AlertDialogTrigger
                disabled={pending}
                render={<Button type="button" size="icon-lg" variant="ghost" />}
                aria-label={t("delete")}
              >
                <HugeiconsIcon icon={Delete02Icon} aria-hidden="true" />
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("confirmDelete")}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {t("deleteHelp")}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={pending}>
                    {t("cancel")}
                  </AlertDialogCancel>
                  <AlertDialogAction
                    type="button"
                    variant="destructive"
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        const next = await removeItem(
                          locale,
                          current.id,
                          current.revision
                        )
                        setResult(next)
                        setConfirmDelete(false)
                        if (next.status === "deleted")
                          router.replace(routes.products)
                      })
                    }
                  >
                    {t("confirmDelete")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
          <p
            role={
              result.status !== "idle" && result.status !== "saved"
                ? "alert"
                : "status"
            }
            className="text-sm"
          >
            {result.status !== "idle" && t(result.status)}
            {result.revalidationPending && <> {t("revalidationPending")}</>}
          </p>
        </div>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
        <ItemContentFields
          translations={input.translations}
          contentLocales={contentLocales}
          publishedLocales={current.publishedLocales}
          hasImage={Boolean(input.imageId)}
          readOnly={readOnly}
          onChange={(language, translation) =>
            setInput((previous) => ({
              ...previous,
              translations: {
                ...previous.translations,
                [language]: translation,
              },
            }))
          }
        />
        <div className="grid min-w-0 gap-6">
          {modeOptions}
          <fieldset
            key={optionsRevision}
            disabled={readOnly}
            className="min-w-0"
          >
            {variantWorkspace}
          </fieldset>
          <Card>
            <CardHeader>
              <CardTitle>{t("status")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Select
                value={input.status}
                disabled={readOnly || !canPublish}
                onValueChange={(value) => {
                  if (ITEM_STATUSES.includes(value as ItemInput["status"]))
                    setInput((previous) => ({
                      ...previous,
                      status: value as ItemInput["status"],
                    }))
                }}
              >
                <SelectTrigger id="item-status" aria-label={t("status")}>
                  <SelectValue>{t(input.status)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ITEM_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {t(status)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>
          <ItemCover
            imageId={input.imageId}
            mediaLabels={mediaLabels}
            readOnly={readOnly}
            onChange={(imageId) =>
              setInput((previous) => ({ ...previous, imageId }))
            }
          />
          {categories && (
            <ItemCategories
              initial={categories}
              item={current}
              disabled={readOnly}
              onRevision={(revision) =>
                setCurrent((previous) => ({ ...previous, revision }))
              }
            />
          )}
        </div>
      </div>
    </form>
  )
}
