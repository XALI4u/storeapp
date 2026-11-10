"use client"

import { useState } from "react"
import { Button } from "@workspace/ui/components/button"
import { DrawerTrigger } from "@workspace/ui/components/drawer"
import { AdminDrawer } from "@/components/admin-drawer"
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
}: {
  labels: MediaLabels
  field: Pick<
    Extract<SettingField, { kind: "image" }>,
    "minWidth" | "minHeight" | "aspectRatio"
  >
  onSelect: (item: MediaItem) => void
  disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <AdminDrawer
      open={open}
      onOpenChange={setOpen}
      title={labels.title}
      description={labels.description}
      closeLabel={labels.close}
      trigger={
        <DrawerTrigger
          render={
            <Button type="button" variant="outline" disabled={disabled} />
          }
        >
          {labels.choose}
        </DrawerTrigger>
      }
    >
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
    </AdminDrawer>
  )
}
