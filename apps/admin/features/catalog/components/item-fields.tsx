"use client"

import { useState } from "react"
import Image from "next/image"
import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { useTranslations } from "@workspace/i18n"
import { ITEM_LIMITS, type ItemTranslation } from "@workspace/commerce/catalog/items"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Label } from "@workspace/ui/components/label"
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@workspace/ui/components/select"
import { Textarea } from "@workspace/ui/components/textarea"
import { TextField } from "@/components/forms/text-field"
import { IconButton } from "@/components/icon-action"
import { localeInfo } from "@/i18n/config"
import { MediaPicker } from "@/features/media/components/media-picker"
import { mediaItemPath } from "@/features/media/paths"
import type { MediaLabels } from "@/features/media/messages"

export type ContentLocale = { value: keyof typeof localeInfo; label: string }
const emptyTranslation = (): ItemTranslation => ({
  name: "",
  slug: "",
  description: "",
  seoTitle: "",
  seoDescription: "",
  imageAlt: "",
})

export function ItemContentFields({
  translations,
  contentLocales,
  publishedLocales,
  hasImage,
  readOnly,
  onChange,
}: {
  translations: Record<string, ItemTranslation>
  contentLocales: readonly ContentLocale[]
  publishedLocales: readonly string[]
  hasImage: boolean
  readOnly: boolean
  onChange: (locale: string, translation: ItemTranslation) => void
}) {
  const t = useTranslations("Products")
  const [activeLocale, setActiveLocale] = useState(contentLocales[0]!.value)
  const text = translations[activeLocale] ?? emptyTranslation()
  const updateText = (field: keyof ItemTranslation, value: string) =>
    onChange(activeLocale, { ...text, [field]: value })
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("content")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-5">
          <div className="grid gap-2">
            <Label htmlFor="item-language">{t("contentLanguage")}</Label>
            <Select
              value={activeLocale}
              onValueChange={(value) => {
                const selected = contentLocales.find(
                  (option) => option.value === value
                )
                if (selected) setActiveLocale(selected.value)
              }}
            >
              <SelectTrigger id="item-language">
                <SelectValue>
                  {
                    contentLocales.find((item) => item.value === activeLocale)
                      ?.label
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {contentLocales.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-5" dir={localeInfo[activeLocale].direction}>
            <TextField
              id="item-name"
              label={t("name")}
              value={text.name}
              maxLength={ITEM_LIMITS.name}
              disabled={readOnly}
              onChange={(event) => updateText("name", event.target.value)}
            />
            <TextField
              id="item-slug"
              label={t("slug")}

              value={text.slug}
              maxLength={ITEM_LIMITS.slug}
              disabled={readOnly || publishedLocales.includes(activeLocale)}
              onChange={(event) => updateText("slug", event.target.value)}
            />
            <div className="grid gap-2">
              <Label htmlFor="item-description">
                {t("contentDescription")}
              </Label>
              <Textarea
                id="item-description"
                value={text.description}
                maxLength={ITEM_LIMITS.description}
                disabled={readOnly}
                onChange={(event) =>
                  updateText("description", event.target.value)
                }
              />
            </div>
            <details className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                {t("searchAppearance")}
              </summary>
              <div className="mt-3 grid gap-4">
                <TextField
                  id="item-seo-title"
                  label={t("seoTitle")}
                  description={t("seoHelp")}
                  value={text.seoTitle}
                  maxLength={ITEM_LIMITS.seoTitle}
                  disabled={readOnly}
                  onChange={(event) =>
                    updateText("seoTitle", event.target.value)
                  }
                />
                <TextField
                  id="item-seo-description"
                  label={t("seoDescription")}
                  value={text.seoDescription}
                  maxLength={ITEM_LIMITS.seoDescription}
                  disabled={readOnly}
                  onChange={(event) =>
                    updateText("seoDescription", event.target.value)
                  }
                />
              </div>
            </details>
            {hasImage && (
              <TextField
                id="item-image-alt"
                label={t("imageAlt")}
                value={text.imageAlt}
                maxLength={ITEM_LIMITS.imageAlt}
                disabled={readOnly}
                onChange={(event) => updateText("imageAlt", event.target.value)}
              />
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export function ItemCover({
  imageId,
  mediaLabels,
  readOnly,
  onChange,
}: {
  imageId: string | null
  mediaLabels: MediaLabels
  readOnly: boolean
  onChange: (id: string | null) => void
}) {
  const t = useTranslations("Products")
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("image")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3">
          {imageId ? (
            <div className="relative aspect-square overflow-hidden rounded-lg border">
              <Image
                src={mediaItemPath(imageId)}
                alt=""
                fill
                sizes="22rem"
                className="object-contain"
                unoptimized
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("noImage")}</p>
          )}
          <MediaPicker
            labels={mediaLabels}
            field={{}}
            disabled={readOnly}
            onSelect={(image) => onChange(image.id)}
          />
          {imageId && (
            <IconButton
              icon={Cancel01Icon}
              label={t("clearImage")}
              disabled={readOnly}
              onClick={() => onChange(null)}
            />
          )}
        </div>
      </CardContent>
    </Card>
  )
}
