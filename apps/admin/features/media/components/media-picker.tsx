"use client"

import { useState } from "react"
import { Button } from "@workspace/ui/components/button"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@workspace/ui/components/sheet"
import {
  imageAssetFits,
  type SettingField,
} from "@workspace/theme-contract/definition"
import type { MediaItem } from "../contracts"
import type { MediaLabels } from "../messages"
import { MediaLibrary } from "./media-library"

export function MediaPicker({
  labels,
  field,
  onSelect,
  disabled,
  direction,
}: {
  labels: MediaLabels
  field: Pick<
    Extract<SettingField, { kind: "image" }>,
    "minWidth" | "minHeight" | "aspectRatio"
  >
  onSelect: (item: MediaItem) => void
  disabled: boolean
  direction: "ltr" | "rtl"
}) {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button type="button" variant="outline" disabled={disabled} />}
      >
        {labels.choose}
      </SheetTrigger>
      <SheetContent
        side={direction === "rtl" ? "left" : "right"}
        dir={direction}
        showCloseButton={false}
      >
        <SheetHeader>
          <SheetTitle>{labels.title}</SheetTitle>
          <SheetDescription>{labels.description}</SheetDescription>
          <SheetClose
            render={
              <Button type="button" variant="outline" className="self-start" />
            }
          >
            {labels.close}
          </SheetClose>
        </SheetHeader>
        <div className="overflow-y-auto px-6 pb-6">
          {open && (
            <MediaLibrary
              labels={labels}
              fits={(item) => imageAssetFits(field, item)}
              onSelect={(item) => {
                onSelect(item)
                setOpen(false)
              }}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
