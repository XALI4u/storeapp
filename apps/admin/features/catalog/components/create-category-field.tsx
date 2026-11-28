"use client"
import { useState } from "react"
import { useTranslations } from "@workspace/i18n"
import { ParentPicker } from "@/features/categories/components/parent-picker"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@workspace/ui/components/card"
export function CreateCategoryField() {
  const t = useTranslations("Products")
  const [id, setId] = useState<string | null>(null)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("categories")}</CardTitle>
      </CardHeader>
      <CardContent>
        {id && <input type="hidden" name="categoryId" value={id} />}
        <ParentPicker
          value={id}
          disabled={false}
          onChange={setId}
          labels={{
            title: t("categoryPickerTitle"),
            description: t("categoryPickerDescription"),
            choose: t("categoryPickerChoose"),
            empty: t("noCategories"),
          }}
        />
      </CardContent>
    </Card>
  )
}
