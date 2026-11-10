"use client"
import { useState, useTransition, type FormEvent } from "react"
import { Delete02Icon } from "@hugeicons/core-free-icons"
import { DetailHeading, IconButton } from "@/components/icon-action"
import { ItemContentFields, ItemCover, type ContentLocale } from "./item-fields"
import { useLocale, useTranslations } from "@workspace/i18n"
import {
  ITEM_STATUSES,
  type ItemView,
  type ItemInput,
} from "@workspace/catalog/items"
import { PHYSICAL_MODES, type PhysicalMode } from "@workspace/catalog/variants"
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
}: {
  item: ItemView | null
  contentLocales: readonly ContentLocale[]
  mediaLabels: MediaLabels
  canWrite: boolean
  canPublish: boolean
  canDelete: boolean
  categories: ItemCategoryPage | null
}) {
  const t = useTranslations("Products"),
    locale = useLocale(),
    router = useRouter()
  const [preparation, setPreparation] = useState<PhysicalMode | null>(null)
  const [current, setCurrent] = useState(item)
  const [input, setInput] = useState<ItemInput>(() =>
    item
      ? editValues(item)
      : {
          status: "draft",
          imageId: null,
          translations: {},
        }
  )
  const [result, setResult] = useState<ItemActionState>({ status: "idle" })
  const [confirmDelete, setConfirmDelete] = useState(false),
    [pending, startTransition] = useTransition()
  const readOnly =
    !canWrite ||
    pending ||
    Boolean(current?.status !== "draft" && current && !canPublish)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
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
        current?.id ?? null,
        current?.revision ?? null,
        clean
      )
      setResult(next)
      if (next.item) {
        setCurrent(next.item)
        setInput(editValues(next.item))
        if (!current)
          router.replace(
            `${routes.products}/${next.item.id}${preparation ? `?preparation=${preparation}` : ""}#product-sale`
          )
        else router.refresh()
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
            current
              ? (current.translations[locale]?.name ??
                Object.values(current.translations)[0]?.name ??
                t("edit"))
              : t("create")
          }
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={readOnly}>
            {t(pending ? "saving" : "save")}
          </Button>
          {current && canDelete && (
            <IconButton
              icon={Delete02Icon}
              label={t("delete")}
              disabled={pending}
              aria-expanded={confirmDelete}
              aria-controls={
                confirmDelete ? "item-delete-confirmation" : undefined
              }
              onClick={() => setConfirmDelete(!confirmDelete)}
            />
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
      {confirmDelete && current && (
        <div
          id="item-delete-confirmation"
          className="border-danger-border bg-danger text-danger-foreground grid justify-items-start gap-3 rounded-xl border p-4"
        >
          <p>{t("deleteHelp")}</p>
          <div className="flex flex-wrap gap-2">
            <Button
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
                  if (next.status === "deleted") router.replace(routes.products)
                })
              }
            >
              {t("confirmDelete")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setConfirmDelete(false)}
            >
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}
      {!item && (
        <Card>
          <CardHeader>
            <CardTitle>{t("preparation")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div
              role="group"
              aria-label={t("preparation")}
              className="flex flex-wrap gap-2"
            >
              {PHYSICAL_MODES.map((mode) => (
                <Button
                  key={mode}
                  type="button"
                  variant={preparation === mode ? "default" : "outline"}
                  aria-pressed={preparation === mode}
                  disabled={readOnly}
                  onClick={() => setPreparation(mode)}
                >
                  {t(mode)}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
        <ItemContentFields
          translations={input.translations}
          contentLocales={contentLocales}
          publishedLocales={current?.publishedLocales ?? []}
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
        <div className="grid gap-6">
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
          {current && categories && (
            <ItemCategories
              initial={categories}
              item={current}
              disabled={readOnly}
              onRevision={(revision) =>
                setCurrent((previous) =>
                  previous ? { ...previous, revision } : previous
                )
              }
            />
          )}
        </div>
      </div>
    </form>
  )
}
